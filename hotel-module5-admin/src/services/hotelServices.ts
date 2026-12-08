import { supabase } from '../lib/supabase';
import { HotelService, HotelServiceCategory } from '../types/database';

export interface CreateHotelServiceInput {
  category: HotelServiceCategory;
  name_en: string;
  name_ar: string;
  description_en?: string;
  description_ar?: string;
  hours?: string;
  is_active: boolean;
  sort_order?: number;
}

export interface UpdateHotelServiceInput extends Partial<CreateHotelServiceInput> {}

const serviceCategories: HotelServiceCategory[] = ['service', 'facility', 'policy'];

function requireId(id: string, label = 'Hotel service ID'): string {
  if (typeof id !== 'string' || !id.trim()) throw new Error(`${label} is required.`);
  return id.trim();
}

function validateServiceInput(input: CreateHotelServiceInput | UpdateHotelServiceInput, requireAll: boolean): void {
  if (requireAll || 'name_en' in input) requireText(input.name_en, 'English service name');
  if (requireAll || 'name_ar' in input) requireText(input.name_ar, 'Arabic service name');
  if (requireAll || 'category' in input) {
    if (!input.category || !serviceCategories.includes(input.category)) throw new Error('Choose a valid hotel service category.');
  }
  if (requireAll || 'is_active' in input) {
    if (typeof input.is_active !== 'boolean') throw new Error('Service active status must be true or false.');
  }
  for (const [key, value] of Object.entries(input)) {
    if (['description_en', 'description_ar', 'hours'].includes(key) && value !== undefined && typeof value !== 'string') {
      throw new Error(`${key} must be text.`);
    }
  }
  if ('sort_order' in input && input.sort_order !== undefined && (!Number.isSafeInteger(input.sort_order) || input.sort_order < 1)) {
    throw new Error('Sort order must be a whole number greater than or equal to 1.');
  }
}

function requireText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  return value.trim();
}

function isHotelService(value: unknown): value is HotelService {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string'
    && typeof row.name_en === 'string'
    && typeof row.name_ar === 'string'
    && typeof row.is_active === 'boolean'
    && typeof row.category === 'string'
    && serviceCategories.includes(row.category as HotelServiceCategory);
}

/**
 * Fetch all hotel_services ordered by sort_order
 */
export async function getHotelServices(): Promise<HotelService[]> {
  const { data, error } = await supabase
    .from('hotel_services')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) {
    throw new Error(error.message || 'Failed to fetch hotel services from Supabase');
  }

  if (!Array.isArray(data) || !data.every(isHotelService)) {
    throw new Error('Supabase returned malformed hotel service records.');
  }
  return data;
}

/**
 * Insert a new hotel_service record
 */
export async function createHotelService(input: CreateHotelServiceInput): Promise<HotelService> {
  validateServiceInput(input, true);
  const values = {
    ...input,
    name_en: requireText(input.name_en, 'English service name'),
    name_ar: requireText(input.name_ar, 'Arabic service name'),
    description_en: input.description_en?.trim() || undefined,
    description_ar: input.description_ar?.trim() || undefined,
    hours: input.hours?.trim() || undefined,
  };
  const { data, error } = await supabase
    .from('hotel_services')
    .insert([values])
    .select()
    .single();

  if (error) {
    throw new Error(error.message || 'Failed to create hotel service');
  }

  if (!isHotelService(data)) throw new Error('Supabase did not return the created hotel service.');
  return data;
}

/**
 * Update an existing hotel_service record
 */
export async function updateHotelService(
  id: string,
  input: UpdateHotelServiceInput
): Promise<HotelService> {
  requireId(id);
  validateServiceInput(input, false);
  if (Object.keys(input).length === 0) throw new Error('Provide at least one hotel service field to update.');
  const values = {
    ...input,
    ...(input.name_en !== undefined ? { name_en: requireText(input.name_en, 'English service name') } : {}),
    ...(input.name_ar !== undefined ? { name_ar: requireText(input.name_ar, 'Arabic service name') } : {}),
    ...(input.description_en !== undefined ? { description_en: input.description_en.trim() || undefined } : {}),
    ...(input.description_ar !== undefined ? { description_ar: input.description_ar.trim() || undefined } : {}),
    ...(input.hours !== undefined ? { hours: input.hours.trim() || undefined } : {}),
  };
  const { data, error } = await supabase
    .from('hotel_services')
    .update(values)
    .eq('id', requireId(id))
    .select()
    .single();

  if (error) {
    throw new Error(error.message || 'Failed to update hotel service');
  }

  if (!isHotelService(data)) throw new Error('Supabase did not return the updated hotel service.');
  return data;
}

/**
 * Toggle active status
 */
export async function toggleHotelServiceActive(
  id: string,
  newActiveState: boolean
): Promise<HotelService> {
  requireId(id);
  if (typeof newActiveState !== 'boolean') throw new Error('Service active status must be true or false.');
  return updateHotelService(id, { is_active: newActiveState });
}

/**
 * Update sort_order for reordering
 */
export async function updateHotelServiceSortOrder(
  id: string,
  newSortOrder: number
): Promise<HotelService> {
  requireId(id);
  if (!Number.isSafeInteger(newSortOrder) || newSortOrder < 1) throw new Error('Sort order must be a whole number greater than or equal to 1.');
  return updateHotelService(id, { sort_order: newSortOrder });
}

/**
 * Delete a hotel_service record
 */
export async function deleteHotelService(id: string): Promise<void> {
  const serviceId = requireId(id);
  const { data, error } = await supabase
    .from('hotel_services')
    .delete()
    .eq('id', serviceId)
    .select('id');

  if (error) {
    throw new Error(error.message || 'Failed to delete hotel service');
  }
  if (!data || data.length !== 1 || data[0].id !== serviceId) {
    throw new Error('Supabase did not confirm that exactly one hotel service was deleted.');
  }
}
