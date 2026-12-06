import { vi } from "vitest";

/**
 * Cria um "query builder" falso do Drizzle: qualquer método encadeado
 * (from, where, limit...) devolve o próprio objeto, e o `await` final
 * resolve com `result`.
 */
export function chain(result: unknown) {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === "then") {
        return (resolve: (v: unknown) => unknown) => resolve(result);
      }
      return () => proxy;
    },
  };
  const proxy: any = new Proxy({}, handler);
  return proxy;
}

export const dbMock = {
  select: vi.fn(),
  selectDistinct: vi.fn(),
  execute: vi.fn(),
};

export const queriesMock = {
  getByCoordinates: vi.fn(),
  getPostosEPrecos: vi.fn(),
};
