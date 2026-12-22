/**
 * The native SDKs the app talks to, as fakes a test can steer. `test/setup.ts`
 * points each module at the matching export here and calls `resetNative()`
 * before every test, so no state leaks between tests.
 *
 * A test changes what the SDK reports through the state objects (`clerk`,
 * `share`), then re-renders; it asserts on calls through the `jest.fn`s.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

// --- @clerk/expo ------------------------------------------------------------

export const clerk = {
  isLoaded: true,
  isAuthFlowComplete: true,
  userId: "user_1" as string | null | undefined,
  getToken: jest.fn(async () => "tok_test" as string | null),
  signOut: jest.fn(async () => {}),
  user: null as {
    fullName: string | null;
    primaryEmailAddress: { emailAddress: string } | null;
    imageUrl: string;
    delete: jest.Mock<Promise<void>, []>;
  } | null,
};

export const clerkExpo = {
  ClerkProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    isLoaded: clerk.isLoaded,
    isSignedIn: typeof clerk.userId === "string",
    userId: clerk.userId,
    getToken: clerk.getToken,
  }),
  useUser: () => ({ isLoaded: clerk.isLoaded, user: clerk.user }),
  useClerk: () => ({ signOut: clerk.signOut }),
};

export const clerkNativeComponents = {
  useAuthViewState: () => ({
    isLoaded: clerk.isLoaded,
    isAuthFlowComplete: clerk.isAuthFlowComplete,
  }),
  AuthView: () => <View testID="clerk-auth-view" />,
  UserProfileView: ({
    onDismiss,
    onHostBack,
  }: {
    onDismiss?: () => void;
    onHostBack?: () => void;
  }) => (
    <Pressable
      testID="clerk-user-profile"
      accessibilityRole="button"
      onPress={onHostBack ?? onDismiss}
    >
      <Text>Profile</Text>
    </Pressable>
  ),
};

export const clerkTokenCache = { tokenCache: {} };

// --- react-native-purchases(-ui) ---------------------------------------------

type CustomerInfoListener = (info: { entitlements: { active: Record<string, unknown> } }) => void;

const customerInfoListeners = new Set<CustomerInfoListener>();

export const purchases = {
  configure: jest.fn(),
  logIn: jest.fn(async () => ({})),
  logOut: jest.fn(async () => ({})),
  isAnonymous: jest.fn(async () => false),
  addCustomerInfoUpdateListener: jest.fn((listener: CustomerInfoListener) => {
    customerInfoListeners.add(listener);
  }),
  removeCustomerInfoUpdateListener: jest.fn((listener: CustomerInfoListener) => {
    customerInfoListeners.delete(listener);
  }),
};

/** What RevenueCat's SDK does when a purchase or renewal lands. */
export function emitCustomerInfo(activeEntitlements: string[]): void {
  const active = Object.fromEntries(activeEntitlements.map((id) => [id, { identifier: id }]));
  for (const listener of customerInfoListeners) listener({ entitlements: { active } });
}

export const revenueCatUI = {
  presentCustomerCenter: jest.fn(async () => undefined),
  Paywall: ({
    onPurchaseCompleted,
    onRestoreCompleted,
    onDismiss,
  }: {
    onPurchaseCompleted?: () => void;
    onRestoreCompleted?: () => void;
    onDismiss?: () => void;
  }) => (
    <View testID="revenuecat-paywall">
      <Pressable accessibilityRole="button" onPress={onPurchaseCompleted}>
        <Text>Purchase</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onRestoreCompleted}>
        <Text>Restore</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onDismiss}>
        <Text>Dismiss</Text>
      </Pressable>
    </View>
  ),
};

// --- expo-observe -----------------------------------------------------------

export const observe = {
  Observe: { configure: jest.fn(), markInteractive: jest.fn() },
  ObserveRoot: { wrap: <T,>(component: T) => component },
};

// --- expo-store-review ------------------------------------------------------

export const storeReview = {
  hasAction: jest.fn(async () => true),
  requestReview: jest.fn(async () => undefined),
  /** What `ios.appStoreUrl` in app.json gives a real build. */
  storeUrl: jest.fn((): string | null => "https://apps.apple.com/app/barklog/id6807319879"),
};

// --- expo-widgets -----------------------------------------------------------

export const expoWidgets = {
  // No App Group off-device: covers.ts treats that as "nothing to write".
  widgetsDirectory: null,
  createWidget: <Snapshot,>(name: string, View: unknown, initial: Snapshot) => ({
    name,
    View,
    initial,
    updateSnapshot: jest.fn(),
  }),
};

// --- expo-sharing -----------------------------------------------------------

export const share = {
  sharedPayloads: [] as unknown[],
  resolvedSharedPayloads: [] as unknown[],
  isResolving: false,
  error: null as Error | null,
  clearSharedPayloads: jest.fn(),
};

export const expoSharing = {
  useIncomingShare: () => ({ ...share }),
};

// --- expo-notifications -------------------------------------------------------

type NotificationData = Record<string, unknown>;
type FakeNotification = { request: { identifier: string; content: { data: NotificationData } } };
type FakeResponse = { actionIdentifier: string; notification: FakeNotification };

const DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT";

const receivedListeners = new Set<(notification: FakeNotification) => void>();
const responseListeners = new Set<() => void>();
let lastResponse: FakeResponse | null = null;

function setLastResponse(response: FakeResponse | null): void {
  lastResponse = response;
  for (const listener of responseListeners) listener();
}

const fakeNotification = (data: NotificationData): FakeNotification => ({
  request: { identifier: "notification-1", content: { data } },
});

const permission = { granted: false };

export const notifications = {
  permission,
  getPermissionsAsync: jest.fn(async () => ({ ...permission })),
  requestPermissionsAsync: jest.fn(async () => ({ ...permission })),
  getExpoPushTokenAsync: jest.fn(async () => ({
    type: "expo" as const,
    data: "ExponentPushToken[test]",
  })),
  setNotificationHandler: jest.fn<void, [{ handleNotification: () => Promise<unknown> }]>(),
  setNotificationCategoryAsync: jest.fn(async () => ({})),
  clearLastNotificationResponse: jest.fn(() => setLastResponse(null)),
};

export const expoNotifications = {
  DEFAULT_ACTION_IDENTIFIER: DEFAULT_ACTION,
  getPermissionsAsync: notifications.getPermissionsAsync,
  requestPermissionsAsync: notifications.requestPermissionsAsync,
  getExpoPushTokenAsync: notifications.getExpoPushTokenAsync,
  setNotificationHandler: notifications.setNotificationHandler,
  setNotificationCategoryAsync: notifications.setNotificationCategoryAsync,
  clearLastNotificationResponse: notifications.clearLastNotificationResponse,
  addNotificationReceivedListener: (listener: (notification: FakeNotification) => void) => {
    receivedListeners.add(listener);
    return { remove: () => receivedListeners.delete(listener) };
  },
  useLastNotificationResponse: () =>
    useSyncExternalStore(
      (listener) => {
        responseListeners.add(listener);
        return () => responseListeners.delete(listener);
      },
      () => lastResponse,
    ),
};

/** A notification arriving while the app is open. */
export function emitNotification(data: NotificationData): void {
  for (const listener of receivedListeners) listener(fakeNotification(data));
}

/** The user tapping a notification, or one of its action buttons. Before a
 * render, it is the tap that launched the app. */
export function emitNotificationResponse(
  data: NotificationData,
  actionIdentifier = DEFAULT_ACTION,
): void {
  setLastResponse({ actionIdentifier, notification: fakeNotification(data) });
}

// ---------------------------------------------------------------------------

export function resetNative(): void {
  Object.assign(clerk, {
    isLoaded: true,
    isAuthFlowComplete: true,
    userId: "user_1",
  });
  clerk.getToken.mockImplementation(async () => "tok_test");
  clerk.signOut.mockReset();
  clerk.signOut.mockResolvedValue(undefined);
  clerk.user = {
    fullName: "Ada Lovelace",
    primaryEmailAddress: { emailAddress: "ada@example.com" },
    imageUrl: "https://img.example/ada.png",
    delete: jest.fn(async () => {}),
  };
  permission.granted = false;
  receivedListeners.clear();
  responseListeners.clear();
  lastResponse = null;
  customerInfoListeners.clear();
  purchases.isAnonymous.mockResolvedValue(false);
  Object.assign(share, {
    sharedPayloads: [],
    resolvedSharedPayloads: [],
    isResolving: false,
    error: null,
  });
  storeReview.hasAction.mockImplementation(async () => true);
  storeReview.storeUrl.mockImplementation(() => "https://apps.apple.com/app/barklog/id6807319879");
}
