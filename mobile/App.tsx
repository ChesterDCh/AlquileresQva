import { useState } from 'react';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from './src/auth';
import { colors } from './src/theme';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { DetailScreen } from './src/screens/DetailScreen';
import { PublishScreen } from './src/screens/PublishScreen';
import { ApplicationsScreen } from './src/screens/ApplicationsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';

type Screen = 'explore' | 'publish' | 'applications' | 'profile' | 'detail';

const tabs = [
  { key: 'explore' as const, label: 'Explorar', icon: 'home-outline' as const },
  { key: 'publish' as const, label: 'Publicar', icon: 'add-circle-outline' as const },
  { key: 'applications' as const, label: 'Solicitudes', icon: 'clipboard-outline' as const },
  { key: 'profile' as const, label: 'Perfil', icon: 'person-outline' as const },
];

function Root() {
  const [screen, setScreen] = useState<Screen>('explore');
  const [propertyId, setPropertyId] = useState('');

  function openProperty(id: string) {
    setPropertyId(id);
    setScreen('detail');
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.body}>
        {screen === 'explore' && <ExploreScreen onOpen={openProperty} />}
        {screen === 'detail' && <DetailScreen id={propertyId} onBack={() => setScreen('explore')} />}
        {screen === 'publish' && <PublishScreen />}
        {screen === 'applications' && <ApplicationsScreen onOpenProperty={openProperty} />}
        {screen === 'profile' && <ProfileScreen />}
      </View>

      {screen !== 'detail' && (
        <View style={styles.tabBar}>
          {tabs.map((tab) => {
            const active = screen === tab.key;
            return (
              <TouchableOpacity key={tab.key} style={styles.tab} onPress={() => setScreen(tab.key)}>
                <Ionicons
                  name={tab.icon}
                  size={21}
                  color={active ? colors.primary : colors.muted}
                />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingBottom: 6,
    paddingTop: 8,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabLabel: { fontSize: 10, color: colors.muted, fontWeight: '600' },
  tabLabelActive: { color: colors.primary, fontWeight: '800' },
});
