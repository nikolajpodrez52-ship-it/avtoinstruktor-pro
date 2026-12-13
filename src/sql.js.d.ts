declare module "sql.js" {
  interface SqlDatabase {
    run(sql: string, params?: Array<string | number | null>): SqlDatabase;
    exec(sql: string): { columns: string[]; values: Array<Array<string | number | Uint8Array | null>> }[];
    export(): Uint8Array;
    close(): void;
  }
  interface SqlStatic {
    Database: new (data?: Uint8Array) => SqlDatabase;
  }
  export default function initSqlJs(config?: { locateFile?: (file: string) => string }): Promise<SqlStatic>;
}
