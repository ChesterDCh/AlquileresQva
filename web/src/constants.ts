/** Provincias de Cuba + municipio especial, en orden alfabético. */
export const cubanProvinces = [
  'Camagüey',
  'Ciego de Ávila',
  'Cienfuegos',
  'Granma',
  'Guantánamo',
  'Holguín',
  'La Habana',
  'La Isla de la Juventud',
  'Las Tunas',
  'Matanzas',
  'Pinar del Río',
  'Sancti Spíritus',
  'Santiago de Cuba',
  'Villa Clara',
];

/** Tipos de renta vacacional que se pueden filtrar en el feed de Revolico. */
export const vacationKinds = [
  { value: 'PLAYA', label: 'Casa en la Playa' },
  { value: 'PISCINA', label: 'Casa con Piscina' },
] as const;

export function isVacationKind(value: string): value is (typeof vacationKinds)[number]['value'] {
  return vacationKinds.some((kind) => kind.value === value);
}

/** APK firmada publicada en el release de GitHub. */
export const APK_DOWNLOAD_URL =
  'https://github.com/ChesterDCh/AlquileresQva/releases/download/v1.7.0/AlquileresQva-1.7.apk';
