import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, type NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { draftFromProfile, emptyDraft } from './domain/onboarding';
import { useI18n } from './i18n';
import { ExerciseDetailScreen, ExerciseLibraryScreen } from './screens/ExerciseScreens';
import { ProfileScreen, ProgressScreen, WelcomeScreen } from './screens/HomeScreens';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { PlanOverviewScreen, ResultScreen, TodayPlanScreen } from './screens/PlanScreens';
import { useAppState } from './state';
import { colors, type } from './theme';

type TabParams = { Today: undefined; Plan: undefined; Progress: undefined; Profile: undefined };
export type RootParams = {
  Welcome: undefined;
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Onboarding: undefined;
  Result: { status: 'ok' | 'blocked' | 'impossible'; reasonCodes: string[] };
  Library: undefined;
  Exercise: { id: string };
};

const Tab = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootParams>();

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
        {() => <TodayPlanScreen onOpenExercise={openExercise} onBrowse={() => navigation.navigate('Library')} />}
      </Tab.Screen>
      <Tab.Screen name="Plan" options={{ title: t('tabs.plan') }}>
        {() => <PlanOverviewScreen onOpenExercise={openExercise} />}
      </Tab.Screen>
      <Tab.Screen name="Progress" component={ProgressScreen} options={{ title: t('tabs.progress') }} />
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

export function RootNavigator({ appVersion }: { appVersion: string }) {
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
            <WelcomeScreen onStart={() => navigation.navigate('Onboarding')} onBrowse={() => navigation.navigate('Library')} />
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
                navigation.reset({
                  index: 0,
                  routes: [{ name: 'Result', params: { status: res.status, reasonCodes: res.status === 'ok' ? res.warnings : res.reasonCodes } }],
                });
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
      </Stack.Navigator>
    </NavigationContainer>
  );
}
