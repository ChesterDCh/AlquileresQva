import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, formatPrice, typeLabel } from '../api';
import { useAuth } from '../auth';
import { colors } from '../theme';
import type { Property } from '../types';

export function DetailScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { user } = useAuth();
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [applied, setApplied] = useState(false);
  const [message, setMessage] = useState('');
  const [income, setIncome] = useState('');
  const [moveIn, setMoveIn] = useState('');

  useEffect(() => {
    let active = true;
    api<Property>(`/properties/${id}`)
      .then((data) => {
        if (!active) return;
        setProperty(data);
        setFavorite(Boolean(data.favorite));
        setApplied(Boolean(data.applied));
      })
      .catch((err) => active && setError((err as Error).message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [id, user?.id]);

  async function toggleFavorite() {
    if (!user) { setError('Inicia sesión para guardar favoritos.'); return; }
    try {
      const data = await api<{ favorite: boolean }>(`/properties/${id}/favorites`, { method: 'POST' });
      setFavorite(data.favorite);
    } catch (err) { setError((err as Error).message); }
  }

  async function apply() {
    setError('');
    setNotice('');
    try {
      await api(`/applications/property/${id}`, {
        method: 'POST',
        body: JSON.stringify({
          message,
          monthlyIncome: income ? Number(income) : undefined,
          moveInDate: moveIn || undefined,
        }),
      });
      setApplied(true);
      setNotice('¡Solicitud enviada correctamente!');
    } catch (err) { setError((err as Error).message); }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>;
  if (!property) return <View style={styles.center}><Text style={styles.error}>{error || 'Propiedad no encontrada'}</Text></View>;

  const isOwner = user?.id === property.owner.id;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <TouchableOpacity style={styles.back} onPress={onBack}>
        <Ionicons name="arrow-back" size={19} color={colors.primary} />
        <Text style={styles.backText}>Volver</Text>
      </TouchableOpacity>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.media}>
          {property.imageUrl ? (
            <Image source={{ uri: property.imageUrl }} style={styles.image} resizeMode="cover" />
          ) : (
            <View style={[styles.image, styles.imageFallback]}>
              <Ionicons name="home-outline" size={54} color="#9dc9be" />
            </View>
          )}
          <TouchableOpacity style={styles.favorite} onPress={toggleFavorite}>
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={22} color={favorite ? colors.danger : colors.muted} />
          </TouchableOpacity>
        </View>

        <Text style={styles.price}>{formatPrice(property.price)} <Text style={styles.perMonth}>/mes</Text></Text>
        <Text style={styles.title}>{property.title}</Text>
        <Text style={styles.location}>
          <Ionicons name="location-outline" size={14} color={colors.muted} /> {property.address}, {property.city}
        </Text>

        <View style={styles.featureRow}>
          <View style={styles.featureBox}><Ionicons name="bed-outline" size={19} color={colors.primary} /><Text style={styles.featureValue}>{property.bedrooms}</Text><Text style={styles.featureLabel}>Recámaras</Text></View>
          <View style={styles.featureBox}><Ionicons name="water-outline" size={19} color={colors.primary} /><Text style={styles.featureValue}>{property.bathrooms}</Text><Text style={styles.featureLabel}>Baños</Text></View>
          <View style={styles.featureBox}><Ionicons name="expand-outline" size={19} color={colors.primary} /><Text style={styles.featureValue}>{property.area} m²</Text><Text style={styles.featureLabel}>Superficie</Text></View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Descripción</Text>
          <Text style={styles.description}>{property.description}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Arrendador</Text>
          <View style={styles.ownerRow}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{property.owner.name.charAt(0)}</Text></View>
            <View>
              <Text style={styles.ownerName}>{property.owner.name}</Text>
              <Text style={styles.muted}>{typeLabel(property.type)}</Text>
            </View>
          </View>
          {property.owner.phone ? (
            <TouchableOpacity style={styles.phoneButton} onPress={() => Linking.openURL(`tel:${property.owner.phone}`)}>
              <Ionicons name="call-outline" size={16} color={colors.primary} />
              <Text style={styles.phoneText}>{property.owner.phone}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {isOwner ? (
          <View style={styles.card}><Text style={styles.muted}>Esta propiedad es tuya.</Text></View>
        ) : applied ? (
          <View style={styles.card}>
            <Ionicons name="checkmark-circle-outline" size={30} color={colors.success} />
            <Text style={styles.sectionTitle}>Solicitud enviada</Text>
            <Text style={styles.muted}>El arrendador la revisará pronto.</Text>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>¿Te interesa esta propiedad?</Text>
            <Text style={styles.muted}>Envía un mensaje al arrendador.</Text>
            <Text style={styles.fieldLabel}>Mensaje</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              multiline
              numberOfLines={4}
              value={message}
              onChangeText={setMessage}
              placeholder="Cuéntale por qué te interesa…"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.fieldLabel}>Ingresos mensuales (opcional)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={income}
              onChangeText={setIncome}
              placeholder="Ej. 30000"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.fieldLabel}>Fecha de mudanza (opcional)</Text>
            <TextInput
              style={styles.input}
              value={moveIn}
              onChangeText={setMoveIn}
              placeholder="AAAA-MM-DD"
              placeholderTextColor={colors.muted}
            />
            <TouchableOpacity style={styles.applyButton} onPress={apply} disabled={!user}>
              <Ionicons name="send-outline" size={17} color="#fff" />
              <Text style={styles.applyText}>{user ? 'Enviar solicitud' : 'Inicia sesión para aplicar'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  back: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  backText: { color: colors.primary, fontWeight: '700' },
  content: { paddingHorizontal: 18, paddingBottom: 30 },
  media: { position: 'relative', height: 240, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.primaryLight },
  image: { width: '100%', height: '100%' },
  imageFallback: { alignItems: 'center', justifyContent: 'center' },
  favorite: { position: 'absolute', right: 12, top: 12, width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  price: { fontSize: 23, fontWeight: '800', color: colors.primary, marginTop: 16 },
  perMonth: { fontSize: 13, fontWeight: '600', color: colors.muted },
  title: { fontSize: 19, fontWeight: '700', color: colors.ink, marginTop: 5 },
  location: { flexDirection: 'row', alignItems: 'center', color: colors.muted, fontSize: 13, marginTop: 7 },
  featureRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  featureBox: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 11, alignItems: 'center' },
  featureValue: { fontWeight: '800', marginTop: 5, color: colors.ink },
  featureLabel: { fontSize: 11, color: colors.muted },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, marginTop: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 8 },
  description: { color: '#4b5b55', lineHeight: 21 },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontWeight: '800', color: colors.primary },
  ownerName: { fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted, fontSize: 13 },
  phoneButton: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 13, padding: 10, borderRadius: 10, backgroundColor: colors.primaryLight },
  phoneText: { color: colors.primary, fontWeight: '700' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#40524c', marginTop: 12, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 11, backgroundColor: '#fff', color: colors.ink },
  textarea: { minHeight: 90, textAlignVertical: 'top' },
  applyButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, padding: 13, borderRadius: 11, marginTop: 16 },
  applyText: { color: '#fff', fontWeight: '800' },
  error: { color: colors.danger, marginTop: 12 },
  notice: { color: colors.success, marginTop: 12, fontWeight: '600' },
});
