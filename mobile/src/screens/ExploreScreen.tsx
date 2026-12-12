import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, buildQuery, formatPrice, typeLabel } from '../api';
import { colors } from '../theme';
import type { Paginated, Property, PropertyType } from '../types';

const options: { label: string; value: '' | PropertyType }[] = [
  { label: 'Todos', value: '' },
  { label: 'Apartamentos', value: 'APARTMENT' },
  { label: 'Casas', value: 'HOUSE' },
];

export function ExploreScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState<'' | PropertyType>('');
  const [items, setItems] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const query = buildQuery({ q: search, type: type || undefined, limit: 24 });
        const data = await api<Paginated<Property>>(`/properties${query}`);
        setItems(data.items);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [search, type],
  );

  useEffect(() => {
    const timer = setTimeout(() => load(), 220);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>AlquileresQva</Text>
        <Text style={styles.subtitle}>Casas y apartamentos en renta</Text>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={19} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Busca ciudad, colonia o dirección"
          placeholderTextColor={colors.muted}
        />
      </View>

      <View style={styles.chips}>
        {options.map((option) => (
          <TouchableOpacity
            key={option.value}
            style={[styles.chip, type === option.value && styles.chipActive]}
            onPress={() => setType(option.value)}
          >
            <Text style={[styles.chipText, type === option.value && styles.chipTextActive]}>
              {option.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {loading && items.length === 0 ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="home-outline" size={44} color={colors.muted} />
              <Text style={styles.emptyTitle}>No encontramos propiedades</Text>
              <Text style={styles.emptyText}>Prueba con otra búsqueda o filtro.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} onPress={() => onOpen(item.id)} activeOpacity={0.9}>
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="cover" />
              ) : (
                <View style={[styles.image, styles.imageFallback]}>
                  <Ionicons name="home-outline" size={38} color="#9dc9be" />
                </View>
              )}
              <View style={styles.typeBadge}>
                <Text style={styles.typeBadgeText}>{typeLabel(item.type)}</Text>
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.price}>{formatPrice(item.price)} <Text style={styles.perMonth}>/mes</Text></Text>
                <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.location} numberOfLines={1}>
                  <Ionicons name="location-outline" size={13} color={colors.muted} /> {item.city} · {item.address}
                </Text>
                <View style={styles.features}>
                  <Text style={styles.feature}><Ionicons name="bed-outline" size={14} /> {item.bedrooms} rec.</Text>
                  <Text style={styles.feature}><Ionicons name="water-outline" size={14} /> {item.bathrooms} baños</Text>
                  <Text style={styles.feature}><Ionicons name="expand-outline" size={14} /> {item.area} m²</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 12 },
  brand: { fontSize: 24, fontWeight: '800', color: colors.primaryDark },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 2 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 18, paddingHorizontal: 13, paddingVertical: 10,
    backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 12,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingVertical: 14 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  chipTextActive: { color: '#fff' },
  list: { paddingHorizontal: 18, paddingBottom: 24 },
  card: { backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden', marginBottom: 16, borderWidth: 1, borderColor: colors.line },
  image: { width: '100%', height: 180, backgroundColor: colors.primaryLight },
  imageFallback: { alignItems: 'center', justifyContent: 'center' },
  typeBadge: { position: 'absolute', left: 12, top: 12, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  typeBadgeText: { fontSize: 10, fontWeight: '800', color: colors.primaryDark, textTransform: 'uppercase' },
  cardBody: { padding: 14 },
  price: { fontSize: 19, fontWeight: '800', color: colors.primary },
  perMonth: { fontSize: 12, fontWeight: '600', color: colors.muted },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 5 },
  location: { fontSize: 12, color: colors.muted, marginTop: 6 },
  features: { flexDirection: 'row', gap: 14, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 12, paddingTop: 10 },
  feature: { fontSize: 12, color: '#4b5b55' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 12, color: colors.ink },
  emptyText: { color: colors.muted, marginTop: 4 },
  error: { color: colors.danger, marginHorizontal: 18, marginBottom: 8 },
});
