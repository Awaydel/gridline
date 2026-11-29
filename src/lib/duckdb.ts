import * as duckdb from '@duckdb/duckdb-wasm';
import {
  quoteIdent,
  quoteLiteral,
  parseNullPercentage,
  sanitizeTableName,
  serializeCsv,
  serializeJson,
  triggerFileDownload,
  buildExplainSql,
} from './formatters';

export interface ColumnMetadata {
  name: string;
  type: string;
  nullable: boolean;
}

export interface TableMetadata {
  name: string;
  rowCount: number;
  columns: ColumnMetadata[];
}

export interface QueryResult {
  columns: string[];
  columnTypes: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  durationMs: number;
}

export interface ColumnProfile {
  columnName: string;
  columnType: string;
  min: unknown;
  max: unknown;
  approxUnique: number;
  avg: unknown;
  std: unknown;
  q25: unknown;
  q50: unknown;
  q75: unknown;
  count: number;
  nullCount: number;
  nullPercentage: number;
}

export interface TableProfile {
  tableName: string;
  totalRows: number;
  totalColumns: number;
  duplicateRows: number;
  missingCellsCount: number;
  missingCellsPercentage: number;
  completenessPercentage: number;
  columns: ColumnProfile[];
}

export type CleaningActionType = 'remove_duplicates' | 'drop_nulls' | 'trim_whitespace';

class DuckDBManager {
  private db: duckdb.AsyncDuckDB | null = null;
  private isInitializing = false;
  private initPromise: Promise<duckdb.AsyncDuckDB> | null = null;
  private undoSnapshots = new Map<string, string>();

  public async getDB(): Promise<duckdb.AsyncDuckDB> {
    if (this.db) {
      return this.db;
    }
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = this.init();
    return this.initPromise;
  }

  private async init(): Promise<duckdb.AsyncDuckDB> {
    if (this.isInitializing && this.initPromise) {
      return this.initPromise;
    }
    this.isInitializing = true;

    try {
      const JSDELIVR_BUNDLES = duckdb.getJsDelivrBundles();
      const bundle = await duckdb.selectBundle(JSDELIVR_BUNDLES);

      // Create Web Worker via Blob to avoid Vite asset path and CORS resolution issues
      const workerBlob = new Blob([`importScripts("${bundle.mainWorker!}");`], {
        type: 'text/javascript',
      });
      const workerUrl = URL.createObjectURL(workerBlob);
      const worker = new Worker(workerUrl);

      const logger = new duckdb.ConsoleLogger();
      const db = new duckdb.AsyncDuckDB(logger, worker);

      await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
      URL.revokeObjectURL(workerUrl);

      // Open in-memory DB with casting to prevent BigInt/Date JS serialization issues
      await db.open({
        path: ':memory:',
        query: {
          castBigIntToDouble: true,
          castDecimalToDouble: true,
          castTimestampToDate: true,
        },
      });

      this.db = db;
      return db;
    } finally {
      this.isInitializing = false;
    }
  }

  public async runQuery(sql: string): Promise<QueryResult> {
    const db = await this.getDB();
    const conn = await db.connect();
    const startTime = performance.now();

    try {
      const arrowTable = await conn.query(sql);
      const durationMs = Math.round((performance.now() - startTime) * 10) / 10;
      const schema = arrowTable.schema;

      const columns = schema.fields.map((f) => f.name);
      const columnTypes = schema.fields.map((f) => f.type.toString());

      const rows: Record<string, unknown>[] = [];
      const numRows = arrowTable.numRows;

      for (let i = 0; i < numRows; i++) {
        const rowObj: Record<string, unknown> = {};
        for (const field of schema.fields) {
          const col = arrowTable.getChild(field.name);
          let val = col ? col.get(i) : null;
          if (typeof val === 'bigint') {
            val = Number(val);
          } else if (val instanceof Date) {
            val = val.toISOString().split('T')[0];
          } else if (typeof val === 'number' && field.type.toString().startsWith('Date')) {
            val = new Date(val).toISOString().split('T')[0];
          }
          rowObj[field.name] = val;
        }
        rows.push(rowObj);
      }

      return {
        columns,
        columnTypes,
        rows,
        rowCount: numRows,
        durationMs,
      };
    } finally {
      await conn.close();
    }
  }

  public async getEngineVersion(): Promise<string> {
    try {
      const res = await this.runQuery('SELECT version() AS v;');
      return String(res.rows[0]?.v ?? '');
    } catch {
      return '';
    }
  }

  public async getTables(): Promise<TableMetadata[]> {
    const showRes = await this.runQuery('SHOW TABLES;');
    const tables: TableMetadata[] = [];

    for (const row of showRes.rows) {
      const tableName = String(row.name || Object.values(row)[0]);
      if (!tableName || tableName.startsWith('__gridline_undo_')) continue;
      const qTable = quoteIdent(tableName);

      try {
        const countRes = await this.runQuery(`SELECT COUNT(*) AS count FROM ${qTable};`);
        const rowCount = Number(countRes.rows[0]?.count ?? 0);

        const descRes = await this.runQuery(`DESCRIBE ${qTable};`);
        const columns: ColumnMetadata[] = descRes.rows.map((r) => ({
          name: String(r.column_name),
          type: String(r.column_type),
          nullable: String(r.null).toUpperCase() === 'YES',
        }));

        tables.push({
          name: tableName,
          rowCount,
          columns,
        });
      } catch (err) {
        console.error(`Error loading table metadata for ${tableName}:`, err);
      }
    }

    return tables;
  }

  public async dropTable(tableName: string): Promise<void> {
    await this.runQuery(`DROP TABLE IF EXISTS ${quoteIdent(tableName)};`);
    const snapName = this.undoSnapshots.get(tableName);
    if (snapName) {
      await this.runQuery(`DROP TABLE IF EXISTS ${quoteIdent(snapName)};`);
      this.undoSnapshots.delete(tableName);
    }
  }

  public async getTablePreview(tableName: string, limit = 25): Promise<QueryResult> {
    return this.runQuery(`SELECT * FROM ${quoteIdent(tableName)} LIMIT ${limit};`);
  }

  public async registerAndLoadFile(file: File): Promise<string> {
    const db = await this.getDB();
    const sanitizedName = sanitizeTableName(file.name);

    const lowerFile = file.name.toLowerCase();
    const isJson = lowerFile.endsWith('.json') || lowerFile.endsWith('.ndjson');
    const isCsv = lowerFile.endsWith('.csv') || lowerFile.endsWith('.tsv') || lowerFile.endsWith('.txt');

    const buffer = new Uint8Array(await file.arrayBuffer());
    await db.registerFileBuffer(file.name, buffer);

    const qTable = quoteIdent(sanitizedName);
    const qFile = quoteLiteral(file.name);

    if (isJson) {
      await this.runQuery(
        `CREATE OR REPLACE TABLE ${qTable} AS SELECT * FROM read_json_auto(${qFile});`
      );
    } else if (isCsv) {
      await this.runQuery(
        `CREATE OR REPLACE TABLE ${qTable} AS SELECT * FROM read_csv_auto(${qFile}, header=True);`
      );
    } else {
      await this.runQuery(
        `CREATE OR REPLACE TABLE ${qTable} AS SELECT * FROM read_csv_auto(${qFile});`
      );
    }

    return sanitizedName;
  }

  public async loadTextAsTable(tableName: string, csvContent: string): Promise<void> {
    const db = await this.getDB();
    const fileName = `${tableName}.csv`;
    await db.registerFileText(fileName, csvContent);
    await this.runQuery(
      `CREATE OR REPLACE TABLE ${quoteIdent(tableName)} AS SELECT * FROM read_csv_auto(${quoteLiteral(fileName)}, header=True);`
    );
  }

  public async getTableProfile(tableName: string): Promise<TableProfile> {
    const qTable = quoteIdent(tableName);

    // 1. Total rows
    const countRes = await this.runQuery(`SELECT COUNT(*) AS total_rows FROM ${qTable};`);
    const totalRows = Number(countRes.rows[0]?.total_rows ?? 0);

    // 2. Duplicate rows: total - count(distinct *)
    let duplicateRows = 0;
    if (totalRows > 0) {
      try {
        const dupRes = await this.runQuery(
          `SELECT (${totalRows} - (SELECT COUNT(*) FROM (SELECT DISTINCT * FROM ${qTable}))) AS dup_count;`
        );
        duplicateRows = Math.max(0, Number(dupRes.rows[0]?.dup_count ?? 0));
      } catch (e) {
        console.warn('Could not compute exact duplicates:', e);
      }
    }

    // 3. Summarize table
    const summarizeRes = await this.runQuery(`SUMMARIZE ${qTable};`);
    const colNames = summarizeRes.rows.map((r) => String(r.column_name ?? '')).filter(Boolean);

    // 4. Exact null counts per column in one scan
    const nullCountsByCol: Record<string, number> = {};
    if (totalRows > 0 && colNames.length > 0) {
      try {
        const selectNulls = colNames
          .map((col, idx) => `(COUNT(*) - COUNT(${quoteIdent(col)})) AS c_${idx}`)
          .join(', ');
        const nullRes = await this.runQuery(`SELECT ${selectNulls} FROM ${qTable};`);
        const nullRow = nullRes.rows[0] ?? {};
        colNames.forEach((col, idx) => {
          nullCountsByCol[col] = Math.max(0, Number(nullRow[`c_${idx}`] ?? 0));
        });
      } catch (e) {
        console.warn('Could not compute exact null counts:', e);
      }
    }

    const columns: ColumnProfile[] = summarizeRes.rows.map((row) => {
      const columnName = String(row.column_name ?? '');
      const exactNulls = nullCountsByCol[columnName];
      const summarizedPct = parseNullPercentage(row.null_percentage);
      const nullCount =
        exactNulls !== undefined
          ? exactNulls
          : Math.round((summarizedPct / 100) * totalRows);
      const nullPct =
        totalRows > 0
          ? Math.round((nullCount / totalRows) * 1000) / 10
          : Math.round(summarizedPct * 10) / 10;

      return {
        columnName,
        columnType: String(row.column_type ?? ''),
        min: row.min,
        max: row.max,
        approxUnique: Number(row.approx_unique ?? 0),
        avg: row.avg,
        std: row.std,
        q25: row.q25,
        q50: row.q50,
        q75: row.q75,
        count: Number(row.count ?? 0),
        nullCount,
        nullPercentage: nullPct,
      };
    });

    const totalColumns = columns.length;
    const missingCellsCount = columns.reduce((acc, c) => acc + c.nullCount, 0);
    const totalCells = totalRows * totalColumns;
    const missingCellsPercentage =
      totalCells > 0 ? Math.round((missingCellsCount / totalCells) * 1000) / 10 : 0;
    const completenessPercentage =
      totalCells > 0 ? Math.round(((totalCells - missingCellsCount) / totalCells) * 1000) / 10 : 100;

    return {
      tableName,
      totalRows,
      totalColumns,
      duplicateRows,
      missingCellsCount,
      missingCellsPercentage,
      completenessPercentage,
      columns,
    };
  }

  public async explainQuery(sql: string): Promise<{ planText: string; durationMs: number }> {
    const explainSql = buildExplainSql(sql);
    if (!explainSql) {
      throw new Error('Введите SQL-запрос для построения плана.');
    }
    const res = await this.runQuery(`${explainSql};`);
    const lines = res.rows
      .map((row) => String(row.explain_value ?? Object.values(row).join(' ')))
      .filter(Boolean);
    return {
      planText: lines.join('\n') || 'План выполнения пуст.',
      durationMs: res.durationMs,
    };
  }

  public hasUndoSnapshot(tableName: string): boolean {
    return this.undoSnapshots.has(tableName);
  }

  public async undoLastCleaning(tableName: string): Promise<void> {
    const snapName = this.undoSnapshots.get(tableName);
    if (!snapName) return;
    const qTable = quoteIdent(tableName);
    const qSnap = quoteIdent(snapName);
    await this.runQuery(`CREATE OR REPLACE TABLE ${qTable} AS SELECT * FROM ${qSnap};`);
    await this.runQuery(`DROP TABLE IF EXISTS ${qSnap};`);
    this.undoSnapshots.delete(tableName);
  }

  public async applyCleaningAction(tableName: string, action: CleaningActionType): Promise<string> {
    const qTable = quoteIdent(tableName);
    const snapName = `__gridline_undo_${sanitizeTableName(tableName)}`;
    const qSnap = quoteIdent(snapName);

    // Обычная таблица в :memory: (а не TEMP), так как runQuery использует отдельные соединения
    await this.runQuery(`CREATE OR REPLACE TABLE ${qSnap} AS SELECT * FROM ${qTable};`);
    this.undoSnapshots.set(tableName, snapName);

    let executedSql = '';
    switch (action) {
      case 'remove_duplicates': {
        executedSql = `CREATE OR REPLACE TABLE ${qTable} AS SELECT DISTINCT * FROM ${qTable};`;
        await this.runQuery(executedSql);
        break;
      }
      case 'drop_nulls': {
        const descRes = await this.runQuery(`DESCRIBE ${qTable};`);
        const colNames = descRes.rows.map((r) => `${quoteIdent(String(r.column_name))} IS NOT NULL`);
        if (colNames.length > 0) {
          const whereClause = colNames.join(' AND ');
          executedSql = `CREATE OR REPLACE TABLE ${qTable} AS SELECT * FROM ${qTable} WHERE ${whereClause};`;
          await this.runQuery(executedSql);
        }
        break;
      }
      case 'trim_whitespace': {
        const descRes = await this.runQuery(`DESCRIBE ${qTable};`);
        const expressions = descRes.rows.map((r) => {
          const col = String(r.column_name);
          const qCol = quoteIdent(col);
          const type = String(r.column_type).toUpperCase();
          if (type.includes('VARCHAR') || type.includes('TEXT') || type.includes('STRING')) {
            return `TRIM(${qCol}) AS ${qCol}`;
          }
          return qCol;
        });
        executedSql = `CREATE OR REPLACE TABLE ${qTable} AS SELECT ${expressions.join(', ')} FROM ${qTable};`;
        await this.runQuery(executedSql);
        break;
      }
    }

    return executedSql;
  }

  public async exportTableToCsv(tableName: string): Promise<void> {
    const res = await this.runQuery(`SELECT * FROM ${quoteIdent(tableName)};`);
    this.downloadCsv(res.columns, res.rows, `${tableName}_export.csv`);
  }

  public async exportTableToJson(tableName: string): Promise<void> {
    const res = await this.runQuery(`SELECT * FROM ${quoteIdent(tableName)};`);
    this.downloadJson(res.rows, `${tableName}_export.json`);
  }

  public downloadCsv(
    columns: string[],
    rows: Record<string, unknown>[],
    filename = 'export.csv'
  ): void {
    const csvContent = serializeCsv(columns, rows);
    if (!csvContent) return;
    triggerFileDownload(csvContent, 'text/csv;charset=utf-8;', filename);
  }

  public downloadJson(
    rows: Record<string, unknown>[],
    filename = 'export.json'
  ): void {
    const jsonContent = serializeJson(rows);
    triggerFileDownload(jsonContent, 'application/json;charset=utf-8;', filename);
  }
}

export const duckdbManager = new DuckDBManager();
