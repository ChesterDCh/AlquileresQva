import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, formatPrice, typeLabel } from '../api';
import { useAuth } from '../auth';
import { colors } from '../theme';
import type { Property, PropertyType } from '../types';

const emptyForm = {
  title: '', description: '', type: 'APARTMENT' as PropertyType, price: '',
  city: '', address: '', bedrooms: '2', bathrooms: '1', area: '', imageUrl: '',
};

export function PublishScreen() {
  const { user } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [mine, setMine] = useState<Property[]>([]);
  const [error, setError] = useState('');

  const loadMine = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<{ items: Property[] }>('/properties/mine');
      setMine(data.items);
    } catch { /* se muestra el error al publicar */ }
  }, [user?.id]);

  useEffect(() => { loadMine(); }, [loadMine]);

  async function publish() {
    setSaving(true);
    setError('');
    try {
      await api('/properties', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          price: Number(form.price),
          bedrooms: Number(form.bedrooms),
          bathrooms: Number(form.bathrooms),
          area: Number(form.area),
          imageUrl: form.imageUrl || undefined,
        }),
      });
      setForm(emptyForm);
      Alert.alert('¡Publicada!', 'Tu propiedad ya está visible en el catálogo.');
      loadMine();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    Alert.alert('Eliminar propiedad', '¿Seguro que quieres eliminarla?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar', style: 'destructive',
        onPress: async () => {
          await api(`/properties/${id}`, { method: 'DELETE' });
          loadMine();
        },
      },
    ]);
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Ionicons name="person-outline" size={42} color={colors.muted} />
        <Text style={styles.emptyTitle}>Inicia sesión para publicar</Text>
        <Text style={styles.muted}>Ve a la pestaña Perfil para entrar o crear una cuenta.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Publicar propiedad</Text>
      <Text style={styles.muted}>Completa los datos para ponerla en renta.</Text>

      <Text style={styles.label}>Título</Text>
      <TextInput style={styles.input} value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Ej. Departamento con balcón" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Descripción</Text>
      <TextInput style={[styles.input, styles.textarea]} multiline numberOfLines={3} value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} placeholder="Cuenta sus características…" placeholderTextColor={colors.muted} />

      <View style={styles.row}>
        <View style={styles.rowItem}>
          <Text style={styles.label}>Tipo</Text>
          <TouchableOpacity style={styles.input} onPress={() => setForm({ ...form, type: form.type === 'APARTMENT' ? 'HOUSE' : 'APARTMENT' })}>
            <Text>{typeLabel(form.type)}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.rowItem}>
          <Text style={styles.label}>Renta mensual</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={form.price} onChangeText={(v) => setForm({ ...form, price: v })} placeholder="15000" placeholderTextColor={colors.muted} />
        </View>
      </View>

      <Text style={styles.label}>Ciudad</Text>
      <TextInput style={styles.input} value={form.city} onChangeText={(v) => setForm({ ...form, city: v })} placeholder="Ej. Guadalajara" placeholderTextColor={colors.muted} />

      <Text style={styles.label}>Dirección</Text>
      <TextInput style={styles.input} value={form.address} onChangeText={(v) => setForm({ ...form, address: v })} placeholder="Calle, número y colonia" placeholderTextColor={colors.muted} />

      <View style={styles.row}>
        <View style={styles.rowItem}>
          <Text style={styles.label}>Recámaras</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={form.bedrooms} onChangeText={(v) => setForm({ ...form, bedrooms: v })} />
        </View>
        <View style={styles.rowItem}>
          <Text style={styles.label}>Baños</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={form.bathrooms} onChangeText={(v) => setForm({ ...form, bathrooms: v })} />
        </View>
        <View style={styles.rowItem}>
          <Text style={styles.label}>m²</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={form.area} onChangeText={(v) => setForm({ ...form, area: v })} />
        </View>
      </View>

      <Text style={styles.label}>URL de imagen (opcional)</Text>
      <TextInput style={styles.input} value={form.imageUrl} onChangeText={(v) => setForm({ ...form, imageUrl: v })} placeholder="https://…" placeholderTextColor={colors.muted} />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity style={styles.publishButton} onPress={publish} disabled={saving}>
        {saving ? <ActivityIndicator color="#fff" /> : <><Ionicons name="add-circle-outline" size={18} color="#fff" /><Text style={styles.publishText}>Publicar propiedad</Text></>}
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Mis propiedades ({mine.length})</Text>
      {mine.length === 0 ? (
        <Text style={styles.muted}>Aún no has publicado nada.</Text>
      ) : mine.map((property) => (
        <View style={styles.mineRow} key={property.id}>
          <View style={{ flex: 1 }}>
            <Text style={styles.mineTitle} numberOfLines={1}>{property.title}</Text>
            <Text style={styles.muted}>{property.city} · {formatPrice(property.price)}/mes</Text>
          </View>
          <TouchableOpacity onPress={() => remove(property.id)}><Ionicons name="trash-outline" size={19} color={colors.danger} /></TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, paddingBottom: 40 },
  heading: { fontSize: 23, fontWeight: '800', color: colors.ink },
  muted: { color: colors.muted, fontSize: 13 },
  label: { fontSize: 12, fontWeight: '700', color: '#40524c', marginTop: 13, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 11, backgroundColor: '#fff', color: colors.ink, justifyContent: 'center' },
  textarea: { minHeight: 80, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 10 },
  rowItem: { flex: 1 },
  publishButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, padding: 14, borderRadius: 12, marginTop: 20 },
  publishText: { color: '#fff', fontWeight: '800' },
  sectionTitle: { fontSize: 17, fontWeight: '800', marginTop: 28, marginBottom: 10, color: colors.ink },
  mineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 11, padding: 12, marginBottom: 9 },
  mineTitle: { fontWeight: '700', color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: colors.background },
  emptyTitle: { fontSize: 17, fontWeight: '800', marginTop: 12, color: colors.ink },
  error: { color: colors.danger, marginTop: 12 },
});
