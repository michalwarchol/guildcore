/** What a tab needs to know about a query, without the query itself. */
export type Loadable<T> = {
  data: T | undefined;
  loading: boolean;
  failed: boolean;
};
