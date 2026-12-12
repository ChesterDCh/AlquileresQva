export interface SeasonRate {
  name: 'Alta' | 'Media' | 'Baja';
  factor: number;
  label: string;
}

/** Temporadas aplicadas a la tarifa base de la propiedad. */
export function seasonFor(date: Date): SeasonRate {
  const month = date.getUTCMonth() + 1;

  if ([6, 7, 8, 12].includes(month)) {
    return { name: 'Alta', factor: 1.25, label: 'Verano y fin de año' };
  }
  if ([4, 5, 9, 10].includes(month)) {
    return { name: 'Media', factor: 1.1, label: 'Primavera y otoño' };
  }
  return { name: 'Baja', factor: 1, label: 'Resto del año' };
}

export function seasonalPrice(basePrice: number, date = new Date()): number {
  const season = seasonFor(date);
  return Math.round(basePrice * season.factor * 100) / 100;
}

export function seasonalThird(basePrice: number, date = new Date()): number {
  return Math.round(seasonalPrice(basePrice, date) / 3 * 100) / 100;
}
