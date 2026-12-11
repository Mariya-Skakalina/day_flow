export type ShoppingItem = {
  id: number;
  name: string;
  quantity: string;
  unit: string;
  comment: string;
  purchased: boolean;
  purchased_at: string | null;
  created_at: string;
  updated_at: string;
};

export const UNITS = ["шт.", "кг", "г", "л", "мл", "упаковка"];

export function formatQuantity(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? String(parsed) : value;
}
