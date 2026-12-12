import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../auth';
import { colors } from '../theme';

export function ProfileScreen() {
  const { user, login, register, logout } = useAuth();
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setError(''); }, [isRegister]);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      if (isRegister) await register(form.name, form.email, form.password, form.phone);
      else await login(form.email, form.password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function fillDemo(email: string) {
    setIsRegister(false);
    setForm({ name: '', email, password: 'demo1234', phone: '' });
  }

  if (user) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.avatarLarge}><Text style={styles.avatarText}>{user.name.charAt(0).toUpperCase()}</Text></View>
        <Text style={styles.name}>{user.name}</Text>
        <Text style={styles.muted}>{user.email}</Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Mi cuenta</Text>
          <View style={styles.infoRow}><Text style={styles.muted}>Nombre</Text><Text style={styles.infoValue}>{user.name}</Text></View>
          <View style={styles.infoRow}><Text style={styles.muted}>Correo</Text><Text style={styles.infoValue}>{user.email}</Text></View>
        </View>

        <TouchableOpacity
          style={styles.logout}
          onPress={() => Alert.alert('Cerrar sesión', '¿Quieres salir de tu cuenta?', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Salir', style: 'destructive', onPress: logout },
          ])}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          <Text style={styles.logoutText}>Cerrar sesión</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>{isRegister ? 'Crear cuenta' : 'Iniciar sesión'}</Text>
      <Text style={styles.muted}>Accede para publicar y gestionar solicitudes.</Text>

      <View style={styles.tabs}>
        <TouchableOpacity style={[styles.tab, !isRegister && styles.tabActive]} onPress={() => setIsRegister(false)}>
          <Text style={[styles.tabText, !isRegister && styles.tabTextActive]}>Entrar</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, isRegister && styles.tabActive]} onPress={() => setIsRegister(true)}>
          <Text style={[styles.tabText, isRegister && styles.tabTextActive]}>Registrarme</Text>
        </TouchableOpacity>
      </View>

      {isRegister ? (
        <>
          <Text style={styles.label}>Nombre</Text>
          <TextInput style={styles.input} value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="Tu nombre" placeholderTextColor={colors.muted} />
        </>
      ) : null}

      <Text style={styles.label}>Correo</Text>
      <TextInput style={styles.input} keyboardType="email-address" autoCapitalize="none" value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} placeholder="tu@correo.com" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Contraseña</Text>
      <TextInput style={styles.input} secureTextEntry value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} placeholder="Mínimo 8 caracteres" placeholderTextColor={colors.muted} />

      {isRegister ? (
        <>
          <Text style={styles.label}>Teléfono (opcional)</Text>
          <TextInput style={styles.input} keyboardType="phone-pad" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} placeholder="55 1234 5678" placeholderTextColor={colors.muted} />
        </>
      ) : (
        <View style={styles.demo}>
          <Text style={styles.demoTitle}>Cuentas de prueba · contraseña demo1234</Text>
          <TouchableOpacity style={styles.demoButton} onPress={() => fillDemo('arrendador@demo.com')}><Text>Arrendador</Text></TouchableOpacity>
          <TouchableOpacity style={styles.demoButton} onPress={() => fillDemo('inquilino@demo.com')}><Text>Inquilino</Text></TouchableOpacity>
        </View>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity style={styles.submit} onPress={submit} disabled={busy}>
        <Text style={styles.submitText}>{busy ? 'Un momento…' : isRegister ? 'Crear cuenta' : 'Entrar'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, paddingBottom: 40 },
  heading: { fontSize: 23, fontWeight: '800', color: colors.ink },
  muted: { color: colors.muted, fontSize: 13 },
  avatarLarge: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 20 },
  avatarText: { fontSize: 30, fontWeight: '800', color: colors.primary },
  name: { fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 12, color: colors.ink },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, marginTop: 22 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10, color: colors.ink },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  infoValue: { fontWeight: '700', color: colors.ink },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 20, padding: 13, borderRadius: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  logoutText: { color: colors.danger, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 20, marginBottom: 10 },
  tab: { flex: 1, padding: 11, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center' },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontWeight: '700', color: colors.muted },
  tabTextActive: { color: '#fff' },
  label: { fontSize: 12, fontWeight: '700', color: '#40524c', marginTop: 13, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 11, backgroundColor: '#fff', color: colors.ink },
  demo: { marginTop: 18, padding: 13, borderRadius: 12, backgroundColor: colors.primaryLight },
  demoTitle: { fontSize: 12, fontWeight: '700', color: colors.primaryDark, marginBottom: 8 },
  demoButton: { backgroundColor: '#fff', padding: 9, borderRadius: 8, marginBottom: 6 },
  submit: { backgroundColor: colors.primary, padding: 14, borderRadius: 11, alignItems: 'center', marginTop: 18 },
  submitText: { color: '#fff', fontWeight: '800' },
  error: { color: colors.danger, marginTop: 12 },
});
