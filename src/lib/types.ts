export type Tier = 'live' | 'preview';

export interface Product {
  id: string;
  name: string;
  origin: string;
  roastLevel: string;
  notes: string[];
  description: string;
  image: string;
  imageAlt: string;
  price: number;
  bagSize: string;
  featured: boolean;
}

export interface Menu {
  products: Product[];
  source: { graphql: string; endpoint: string; record: string; fetchedAt: string };
  raw: Record<string, unknown>;
}
