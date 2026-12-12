/** Reglas compartidas para editar y moderar publicaciones. */

export type PropertyLifecycleStatus = 'DISPONIBLE' | 'RESERVADA' | 'OCUPADA' | 'RECHAZADA';

export type EditableApplication = {
  status: string;
  reservationConfirmed: boolean;
  updatedAt: Date;
};

export type EditPolicy = {
  status: PropertyLifecycleStatus;
  canEdit: boolean;
  editBlockedUntil: string | null;
  editBlockReason: string | null;
};

export const ADMIN_DELETE_WINDOW_DAYS = 7;
export const ADMIN_DELETE_WINDOW_MS = ADMIN_DELETE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const editWaitMs: Record<string, number> = {
  HOURLY: 24 * 60 * 60 * 1000,
  DAILY: 7 * 24 * 60 * 60 * 1000,
  MONTHS: 21 * 24 * 60 * 60 * 1000,
  INDEFINITE: 21 * 24 * 60 * 60 * 1000,
};

const editWaitLabels: Record<string, string> = {
  HOURLY: '24 horas',
  DAILY: 'una semana',
  MONTHS: '3 semanas',
  INDEFINITE: '3 semanas',
};

export function propertyStatusFromApplications(
  applications: Pick<EditableApplication, 'status' | 'reservationConfirmed'>[],
): PropertyLifecycleStatus {
  if (applications.some((item) => item.reservationConfirmed && item.status !== 'REJECTED')) {
    return 'RESERVADA';
  }
  if (applications.some((item) => item.status === 'APPROVED' && !item.reservationConfirmed)) {
    return 'OCUPADA';
  }
  if (applications.some((item) => item.status === 'REJECTED')) return 'RECHAZADA';
  return 'DISPONIBLE';
}

/** Disponible, reservada y rechazada se editan siempre; ocupada respeta un plazo. */
export function getEditPolicy(
  property: { rentalType: string | null },
  applications: EditableApplication[],
  availableCount: number,
): EditPolicy {
  const status = propertyStatusFromApplications(applications);

  if (status !== 'OCUPADA') {
    return { status, canEdit: true, editBlockedUntil: null, editBlockReason: null };
  }

  const occupied = applications.find(
    (item) => item.status === 'APPROVED' && !item.reservationConfirmed,
  );
  const rentalType = property.rentalType || 'MONTHS';
  const waitMs = editWaitMs[rentalType] ?? editWaitMs.MONTHS;
  // En renting mensual solo hay espera si quedan al menos 2 anuncios disponibles.
  const mustWait = rentalType === 'MONTHS' || rentalType === 'INDEFINITE' ? availableCount >= 2 : true;
  if (!mustWait) {
    return { status, canEdit: true, editBlockedUntil: null, editBlockReason: null };
  }

  const until = new Date((occupied?.updatedAt ?? new Date()).getTime() + waitMs);
  if (Date.now() >= until.getTime()) {
    return { status, canEdit: true, editBlockedUntil: null, editBlockReason: null };
  }

  return {
    status,
    canEdit: false,
    editBlockedUntil: until.toISOString(),
    editBlockReason: `Esta propiedad está ocupada. Podrás editarla en ${editWaitLabels[rentalType] ?? '3 semanas'}.`,
  };
}

export type AdminDeletePolicy = {
  status: PropertyLifecycleStatus;
  canDelete: boolean;
  reason: string | null;
  viewsCount: number;
  isRecent: boolean;
  isAvailable: boolean;
};

/**
 * Solo se elimina una publicación disponible, reciente y sin visitas.
 * Reservada, ocupada o rechazada se conserva; el administrador todavía puede editarla.
 */
export function adminDeletePolicy(input: {
  available: boolean;
  createdAt: Date;
  applications: Pick<EditableApplication, 'status' | 'reservationConfirmed'>[];
  viewsCount: number;
  hidden: boolean;
  now?: Date;
}): AdminDeletePolicy {
  const status = propertyStatusFromApplications(input.applications);
  const now = input.now ?? new Date();
  const isRecent = now.getTime() - input.createdAt.getTime() <= ADMIN_DELETE_WINDOW_MS;
  const isAvailable = input.available && status === 'DISPONIBLE';

  const base = {
    status,
    viewsCount: input.viewsCount,
    isRecent,
    isAvailable,
  };

  if (input.hidden) {
    return {
      ...base,
      canDelete: false,
      reason: 'La publicación ya fue eliminada de la página principal.',
    };
  }

  if (status === 'RESERVADA') {
    return {
      ...base,
      canDelete: false,
      reason:
        'No se puede eliminar una publicación reservada mientras la cuenta que publicó la propiedad exista.',
    };
  }

  if (status === 'OCUPADA') {
    return {
      ...base,
      canDelete: false,
      reason: 'No se puede eliminar una propiedad ocupada. Puedes editarla.',
    };
  }

  if (status === 'RECHAZADA') {
    return {
      ...base,
      canDelete: false,
      reason: 'No se puede eliminar una propiedad rechazada. Puedes editarla.',
    };
  }

  if (!input.available) {
    return {
      ...base,
      canDelete: false,
      reason: 'No se puede eliminar una publicación que no está disponible. Puedes editarla.',
    };
  }

  if (!isRecent) {
    return {
      ...base,
      canDelete: false,
      reason: `Solo se puede eliminar una publicación reciente, con menos de ${ADMIN_DELETE_WINDOW_DAYS} días. Puedes editarla.`,
    };
  }

  if (input.viewsCount > 0) {
    return {
      ...base,
      canDelete: false,
      reason: 'Solo se puede eliminar una publicación que todavía no haya sido vista. Puedes editarla.',
    };
  }

  return { ...base, canDelete: true, reason: null };
}

export function parseAdminEditChanges(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 40)
      : [];
  } catch {
    return [];
  }
}
