declare module "*.mjs" {
  export function pendingMigrations(
    paths: string[],
    applied: string[],
  ): { name: string; path: string }[];

  export function runPreSignInSignOut(opts: {
    livePreview: boolean;
    hasBearer: boolean;
    requestSignOut: () => Promise<unknown>;
    clearToken: () => void;
  }): Promise<void>;

  export function runSignOut(opts: {
    livePreview: boolean;
    hasBearer: boolean;
    requestSignOut: () => Promise<unknown>;
    clearToken: () => void;
    redirect: () => void;
  }): Promise<void>;
}
