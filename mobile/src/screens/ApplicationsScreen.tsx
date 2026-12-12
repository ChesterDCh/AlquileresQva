import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, formatPrice } from '../api';
import { useAuth } from '../auth';
import { colors } from '../theme';
import type { Application, Property } from '../types';

type Tab = 'recibidas' | 'mias' | 'favoritos';

const tabs: { key: Tab; label: string }[] = [
  { key: 'recibidas', label: 'Recibidas' },
  { key: 'mias', label: 'Mis solicitudes' },
  { key: 'favoritos', label: 'Favoritos' },
];

const statusLabel: Record<string, string> = { PENDING: 'Pendiente', APPROVED: 'Aprobada', REJECTED: 'Rechazada' };

const formatDate = (value?: string | null) =>
  value ? new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';

export function ApplicationsScreen({ onOpenProperty }: { onOpenProperty: (id: string) => void }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('recibidas');
  const [items, setItems] = useState<Application[]>([]);
  const [favorites, setFavorites] = useState<Property[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      if (tab === 'favoritos') {
        const data = await api<{ items: Property[] }>('/properties/favorites');
        setFavorites(data.items);
      } else {
        const endpoint = tab === 'recibidas' ? '/applications/received' : '/applications/mine';
        const data = await api<{ items: Application[] }>(endpoint);
        setItems(data.items);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [tab, user?.id]);

  useEffect(() => { load(); }, [load]);

  async function changeStatus(id: string, status: 'APPROVED' | 'REJECTED') {
    await api(`/applications/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    load();
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Ionicons name="clipboard-outline" size={42} color={colors.muted} />
        <Text style={styles.emptyTitle}>Inicia sesión para ver tus solicitudes</Text>
        <Text style={styles.muted}>Ve a la pestaña Perfil.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Solicitudes</Text>
      <View style={styles.tabs}>
        {tabs.map((item) => (
          <TouchableOpacity key={item.key} style={[styles.tab, tab === item.key && styles.tabActive]} onPress={() => setTab(item.key)}>
            <Text style={[styles.tabText, tab === item.key && styles.tabTextActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : null}

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'favoritos' ? (
          favorites.length === 0 ? <Empty title="Sin favoritos" text="Guarda propiedades desde el catálogo." /> : favorites.map((property) => (
            <TouchableOpacity key={property.id} style={styles.card} onPress={() => onOpenProperty(property.id)}>
              <Text style={styles.cardTitle}>{property.title}</Text>
              <Text style={styles.muted}>{property.city} · {formatPrice(property.price)}/mes</Text>
            </TouchableOpacity>
          ))
        ) : items.length === 0 ? (
          <Empty
            title={tab === 'recibidas' ? 'Sin solicitudes recibidas' : 'No has enviado solicitudes'}
            text={tab === 'recibidas' ? 'Te avisaremos cuando alguien aplica a tus propiedades.' : 'Explora el catálogo y aplica a una propiedad.'}
          />
        ) : items.map((item) => (
          <View style={styles.card} key={item.id}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {tab === 'recibidas' ? item.tenant?.name : item.property?.title}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {tab === 'recibidas' ? item.property?.title : item.property?.city}
                </Text>
              </View>
              <View style={[styles.badge, item.status === 'APPROVED' ? styles.status_approved : item.status === 'REJECTED' ? styles.status_rejected : styles.status_pending]}>
                <Text style={styles.badgeText}>{statusLabel[item.status]}</Text>
              </View>
            </View>
            <Text style={styles.message}>“{item.message}”</Text>
            <Text style={styles.meta}>{formatDate(item.createdAt)}</Text>
            {tab === 'recibidas' && item.status === 'PENDING' ? (
              <View style={styles.actions}>
                <TouchableOpacity style={[styles.action, styles.approve]} onPress={() => changeStatus(item.id, 'APPROVED')}>
                  <Text style={styles.actionText}>Aprobar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.action, styles.reject]} onPress={() => changeStatus(item.id, 'REJECTED')}>
                  <Text style={styles.actionText}>Rechazar</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {tab === 'mias' ? (
              <TouchableOpacity style={styles.link} onPress={() => item.property && onOpenProperty(item.property.id)}>
                <Text style={styles.linkText}>Ver propiedad →</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="clipboard-outline" size={38} color={colors.muted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  heading: { fontSize: 23, fontWeight: '800', color: colors.ink, paddingHorizontal: 18, paddingTop: 18 },
  tabs: { flexDirection: 'row', gap: 7, paddingHorizontal: 18, paddingVertical: 14 },
  tab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  tabTextActive: { color: '#fff' },
  content: { paddingHorizontal: 18, paddingBottom: 30 },
  loader: { marginVertical: 10 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 15, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  cardTitle: { fontWeight: '800', color: colors.ink, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 12 },
  message: { color: '#4b5b55', marginTop: 10, fontSize: 13 },
  meta: { color: colors.muted, fontSize: 11, marginTop: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  status_pending: { backgroundColor: '#fffbeb' },
  status_approved: { backgroundColor: '#ecfdf3' },
  status_rejected: { backgroundColor: '#fff1f3' },
  actions: { flexDirection: 'row', gap: 9, marginTop: 13 },
  action: { flex: 1, padding: 10, borderRadius: 9, alignItems: 'center' },
  approve: { backgroundColor: colors.primary },
  reject: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line },
  actionText: { fontWeight: '800', fontSize: 12, color: colors.primary },
  link: { marginTop: 10 },
  linkText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  empty: { alignItems: 'center', padding: 40 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: colors.background },
  error: { color: colors.danger, paddingHorizontal: 18, marginBottom: 8 },
});
