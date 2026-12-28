import type { Workout } from '@fc/contracts';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, type NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { draftFromProfile, emptyDraft } from './domain/onboarding';
import type { MeasurementType } from './domain/measurements';
import { useI18n } from './i18n';
import { ExerciseDetailScreen, ExerciseLibraryScreen } from './screens/ExerciseScreens';
import { FoodJournalScreen } from './screens/FoodScreen';
import { FreeWorkoutScreen } from './screens/FreeWorkoutScreen';
import { ProfileScreen, ProgressScreen, WelcomeScreen } from './screens/HomeScreens';
import { MeasurementScreen } from './screens/MeasurementScreens';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { PlanOverviewScreen, ResultScreen, TodayPlanScreen } from './screens/PlanScreens';
import { SessionDetailsScreen } from './screens/SessionDetailsScreen';
import { SessionFlow, type SessionSource } from './screens/session/SessionFlow';
import { useAppState } from './state';
import { colors, type } from './theme';

type TabParams = { Today: undefined; Plan: undefined; Progress: undefined; Profile: undefined };
type SessionParams = { date: string } | { resume: true } | { workout: Workout };
export type RootParams = {
  Welcome: undefined;
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Onboarding: undefined;
  Result: { status: 'ok' | 'blocked' | 'impossible'; reasonCodes: string[] };
  Library: undefined;
  Exercise: { id: string };
  Session: SessionParams;
  Free: undefined;
  SessionDetails: { sessionId: string };
  Measurements: { type: MeasurementType };
  Food: undefined;
};

const Tab = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootParams>();

/** The source is fixed when the screen opens; later state changes (e.g. the checkpoint being cleared) do not swap it. */
function SessionRoute({ params, onClose }: Readonly<{ params: SessionParams; onClose: () => void }>) {
  const { plan, checkpoint } = useAppState();
  const [source] = useState<SessionSource | undefined>(() => {
    if ('resume' in params) return checkpoint && { kind: 'resume', checkpoint };
    if ('workout' in params) return { kind: 'free', workout: params.workout };
    const day = plan?.days.find((d) => d.date === params.date);
    return day && { kind: 'plan', day };
  });
  return source ? <SessionFlow source={source} onClose={onClose} /> : null;
}

function Tabs({ navigation, appVersion }: NativeStackScreenProps<RootParams, 'Tabs'> & { appVersion: string }) {
  const { t } = useI18n();
  const openExercise = (id: string) => navigation.navigate('Exercise', { id });
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: type.small, fontWeight: '600' },
        tabBarIcon: () => null,
        tabBarIconStyle: { display: 'none' },
      }}>
      <Tab.Screen name="Today" options={{ title: t('tabs.today') }}>
        {() => (
          <TodayPlanScreen
            onOpenExercise={openExercise}
            onBrowse={() => navigation.navigate('Library')}
            onStart={(date) => navigation.navigate('Session', { date })}
            onResume={() => navigation.navigate('Session', { resume: true })}
            onFree={() => navigation.navigate('Free')}
            onFood={() => navigation.navigate('Food')}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Plan" options={{ title: t('tabs.plan') }}>
        {() => <PlanOverviewScreen onOpenExercise={openExercise} />}
      </Tab.Screen>
      <Tab.Screen name="Progress" options={{ title: t('tabs.progress') }}>
        {() => (
          <ProgressScreen
            onOpen={(sessionId) => navigation.navigate('SessionDetails', { sessionId })}
            onMeasurement={(type) => navigation.navigate('Measurements', { type })}
            onFood={() => navigation.navigate('Food')}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Profile" options={{ title: t('tabs.profile') }}>
        {() => (
          <ProfileScreen
            appVersion={appVersion}
            onEdit={() => navigation.navigate('Onboarding')}
            onDeleted={() => navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] })}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

export function RootNavigator({ appVersion }: Readonly<{ appVersion: string }>) {
  const { t } = useI18n();
  const { ready, profile, plan, completeOnboarding } = useAppState();
  const initialRoute = useRef<'Tabs' | 'Welcome' | null>(null);
  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  initialRoute.current ??= plan ? 'Tabs' : 'Welcome';
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName={initialRoute.current}
        screenOptions={{ headerTintColor: colors.primary, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="Welcome" options={{ headerShown: false }}>
          {({ navigation }) => (
            <WelcomeScreen
              appVersion={appVersion}
              onStart={() => navigation.navigate('Onboarding')}
              onBrowse={() => navigation.navigate('Library')}
              onRestored={() => navigation.reset({ index: 0, routes: [{ name: 'Tabs' }] })}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Tabs" options={{ headerShown: false }}>
          {(props) => <Tabs {...props} appVersion={appVersion} />}
        </Stack.Screen>
        <Stack.Screen name="Onboarding" options={{ title: t('onboarding.title') }}>
          {({ navigation }) => (
            <OnboardingScreen
              initial={profile ? draftFromProfile(profile) : emptyDraft()}
              onFinish={async (draft) => {
                const res = await completeOnboarding(draft);
                const result = { name: 'Result' as const, params: { status: res.status, reasonCodes: res.status === 'ok' ? res.warnings : res.reasonCodes } };
                navigation.reset(
                  res.status === 'ok' ? { index: 1, routes: [{ name: 'Tabs' }, result] } : { index: 0, routes: [result] },
                );
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Result" options={{ title: t('onboarding.result.title'), headerBackVisible: false }}>
          {({ route, navigation }) => (
            <ResultScreen
              result={route.params}
              onStart={() => navigation.reset({ index: 0, routes: [{ name: 'Tabs' }] })}
              onEdit={() => navigation.navigate('Onboarding')}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Library" options={{ title: t('screens.library.title') }}>
          {({ navigation }) => <ExerciseLibraryScreen onOpen={(id) => navigation.navigate('Exercise', { id })} />}
        </Stack.Screen>
        <Stack.Screen name="Exercise" options={{ title: '' }}>
          {({ route, navigation }) => (
            <ExerciseDetailScreen id={route.params.id} onOpen={(id) => navigation.push('Exercise', { id })} />
          )}
        </Stack.Screen>
        <Stack.Screen name="Session" options={{ title: t('screens.session.title'), gestureEnabled: false }}>
          {({ route, navigation }) => <SessionRoute params={route.params} onClose={() => navigation.goBack()} />}
        </Stack.Screen>
        <Stack.Screen name="Free" options={{ title: t('free.title') }}>
          {({ navigation }) => <FreeWorkoutScreen onStart={(workout) => navigation.replace('Session', { workout })} />}
        </Stack.Screen>
        <Stack.Screen name="SessionDetails" options={{ title: t('screens.progress.open') }}>
          {({ route, navigation }) => <SessionDetailsScreen sessionId={route.params.sessionId} onClose={() => navigation.goBack()} />}
        </Stack.Screen>
        <Stack.Screen name="Measurements" options={({ route }) => ({ title: t(`measurements.names.${route.params.type}`) })}>
          {({ route }) => <MeasurementScreen type={route.params.type} />}
        </Stack.Screen>
        <Stack.Screen name="Food" options={{ title: t('food.title') }}>
          {() => <FoodJournalScreen />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}
