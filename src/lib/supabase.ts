import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL;
const supabasePublishableKey =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  import.meta.env?.VITE_SUPABASE_KEY;

const DEFAULT_CATEGORIES = [
  { id: 'cat-textiles', name: 'Textiles & Weaving' },
  { id: 'cat-pottery', name: 'Pottery & Ceramics' },
  { id: 'cat-jewelry', name: 'Jewelry' },
  { id: 'cat-woodwork', name: 'Woodwork' },
  { id: 'cat-metalwork', name: 'Metalwork' },
  { id: 'cat-decor', name: 'Home Decor' },
  { id: 'cat-art', name: 'Paintings & Art' },
];

function createMockSupabaseClient() {
  const inMemoryTables: Record<string, any[]> = {
    categories: [...DEFAULT_CATEGORIES],
    products: [],
    customization_requests: [],
    orders: [],
    order_items: [],
    payments: [],
    refunds: [],
    wishlists: [],
    product_reviews: [],
    user_activity: [],
  };

  return {
    storage: {
      from: (bucket: string) => ({
        upload: async (filePath: string, file: any) => {
          let publicUrl = '';
          if (typeof file === 'string') {
            publicUrl = file;
          } else if (file instanceof Blob || file instanceof File) {
            publicUrl = URL.createObjectURL(file);
          } else {
            publicUrl = `https://mock-storage.kalakriti.local/${bucket}/${filePath}`;
          }
          return { data: { path: filePath, publicUrl }, error: null };
        },
        getPublicUrl: (filePath: string) => ({
          data: {
            publicUrl:
              filePath.startsWith('http') || filePath.startsWith('data:') || filePath.startsWith('blob:')
                ? filePath
                : `https://mock-storage.kalakriti.local/${bucket}/${filePath}`,
          },
        }),
      }),
    },
    from: (tableName: string) => {
      if (!inMemoryTables[tableName]) {
        inMemoryTables[tableName] = [];
      }
      let currentRecords = [...inMemoryTables[tableName]];
      const filterPredicates: ((rec: any) => boolean)[] = [];

      const applyFilters = (records: any[]) =>
        records.filter((rec) => filterPredicates.every((fn) => fn(rec)));

      const queryBuilder: any = {
        select: (_columns?: string) => queryBuilder,
        order: (col?: string, opts?: { ascending?: boolean }) => {
          if (col) {
            const asc = opts?.ascending !== false;
            currentRecords = [...currentRecords].sort((a, b) => {
              const av = a[col];
              const bv = b[col];
              if (av === bv) return 0;
              return asc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
            });
          }
          return queryBuilder;
        },
        limit: (n: number) => {
          currentRecords = currentRecords.slice(0, n);
          return queryBuilder;
        },
        eq: (field: string, val: any) => {
          const pred = (rec: any) => rec[field] === val;
          filterPredicates.push(pred);
          currentRecords = currentRecords.filter(pred);
          return queryBuilder;
        },
        neq: (field: string, val: any) => {
          const pred = (rec: any) => rec[field] !== val;
          filterPredicates.push(pred);
          currentRecords = currentRecords.filter(pred);
          return queryBuilder;
        },
        in: (field: string, vals: any[]) => {
          const set = new Set(vals);
          const pred = (rec: any) => set.has(rec[field]);
          filterPredicates.push(pred);
          currentRecords = currentRecords.filter(pred);
          return queryBuilder;
        },
        insert: (data: any | any[]) => {
          const items = Array.isArray(data) ? data : [data];
          const newEntries = items.map((item) => ({
            id: item.id || `mock_${tableName}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
            ...item,
            created_at: item.created_at || new Date().toISOString(),
          }));
          inMemoryTables[tableName].push(...newEntries);
          currentRecords = newEntries;
          return queryBuilder;
        },
        upsert: (data: any | any[], opts?: { onConflict?: string }) => {
          const items = Array.isArray(data) ? data : [data];
          const conflictCols = opts?.onConflict ? opts.onConflict.split(',').map((s) => s.trim()) : ['id'];
          const updatedEntries: any[] = [];
          for (const item of items) {
            const idx = inMemoryTables[tableName].findIndex((existing) =>
              conflictCols.every((col) => existing[col] !== undefined && existing[col] === item[col])
            );
            if (idx >= 0) {
              inMemoryTables[tableName][idx] = { ...inMemoryTables[tableName][idx], ...item };
              updatedEntries.push(inMemoryTables[tableName][idx]);
            } else {
              const entry = {
                id: item.id || `mock_${tableName}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
                ...item,
                created_at: item.created_at || new Date().toISOString(),
              };
              inMemoryTables[tableName].push(entry);
              updatedEntries.push(entry);
            }
          }
          currentRecords = updatedEntries;
          return queryBuilder;
        },
        update: (updates: any) => {
          inMemoryTables[tableName] = inMemoryTables[tableName].map((rec) =>
            applyFilters([rec]).length > 0 ? { ...rec, ...updates } : rec
          );
          currentRecords = applyFilters(inMemoryTables[tableName]);
          return queryBuilder;
        },
        delete: () => {
          const deleted = applyFilters(inMemoryTables[tableName]);
          inMemoryTables[tableName] = inMemoryTables[tableName].filter(
            (rec) => !deleted.includes(rec)
          );
          currentRecords = deleted;
          return queryBuilder;
        },
        maybeSingle: async () => {
          return { data: currentRecords[0] || null, error: null };
        },
        single: async () => {
          return { data: currentRecords[0] || null, error: null };
        },
        then: (resolve: (val: any) => any, reject?: (err: any) => any) => {
          return Promise.resolve({ data: currentRecords, error: null }).then(resolve, reject);
        },
      };

      return queryBuilder;
    },
  };
}

let clientInstance: SupabaseClient | any;

if (
  supabaseUrl &&
  supabasePublishableKey &&
  typeof supabaseUrl === 'string' &&
  supabaseUrl.startsWith('http')
) {
  try {
    clientInstance = createClient(supabaseUrl, supabasePublishableKey);
  } catch (err) {
    console.warn('[AI Studio] Supabase client initialization failed, falling back to mock:', err);
    clientInstance = createMockSupabaseClient();
  }
} else {
  clientInstance = createMockSupabaseClient();
}

export const supabase = clientInstance;

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabasePublishableKey &&
    typeof supabaseUrl === 'string' &&
    supabaseUrl.startsWith('http')
  );
};
