# Gridline

Локальный SQL-клиент, профайлер таблиц и конструктор графиков, работающий полностью в браузере на базе DuckDB-Wasm. CSV, TSV и JSON файлы обрабатываются в оперативной памяти клиента через Web Worker без отправки данных на внешний сервер.

```mermaid
flowchart LR
    A["Браузер"] --> B["React + TypeScript"]
    B --> C["Web Worker (Blob)"]
    C --> D["DuckDB-Wasm (:memory:)"]
    D -->|Apache Arrow| B
    B --> E["Профиль данных"]
    B --> F["SQL-редактор"]
    B --> G["Графики"]
```

## Возможности

- **Локальное выполнение**: загрузка файлов и SQL-запросы выполняются в браузере через DuckDB-Wasm.
- **Профилирование таблиц**: подсчёт строк, полных дубликатов, доли `NULL` по каждому полю, уникальных значений, минимума, медианы (`p50`), среднего и максимума через `SUMMARIZE` и SQL.
- **Очистка таблиц**: удаление точных дубликатов (`SELECT DISTINCT *`), удаление строк с `NULL`, `TRIM()` для строковых колонок и выгрузка результата в CSV (с UTF-8 BOM для Excel) или JSON.
- **SQL-редактор**: CodeMirror 6 с автодополнением таблиц и колонок из текущей схемы, запуском по `Ctrl+Enter` / `Cmd+Enter`, историей запросов, клиентской сортировкой столбцов и пагинацией по 50 строк.
- **Графики**: построение столбчатых, линейных, площадных и круговых диаграмм по результатам SQL-запросов с выбором осей, агрегации (`Авто`, `Сумма`, `Среднее`, `Количество`, `Без агрегации`) и сортировки.

## Архитектурные детали

- DuckDB-Wasm запускается в отдельном Web Worker через `Blob` URL (`importScripts`), что исключает проблемы с путями бандлера и CORS при сборке Vite.
- База открывается с параметрами `castBigIntToDouble`, `castDecimalToDouble` и `castTimestampToDate`, чтобы результаты Arrow корректно сериализовались в JavaScript и графиках.

## Стек

- DuckDB-Wasm (`@duckdb/duckdb-wasm`)
- React 19, TypeScript, Vite 6
- Tailwind CSS v4
- CodeMirror 6 (`@uiw/react-codemirror`, `@codemirror/lang-sql`)
- Recharts, Lucide React

## Запуск

```bash
npm install
npm run dev
```

Приложение откроется на `http://localhost:5173`. Для тестов и сборки production-версии:

```bash
npm test
npx tsc --noEmit
npm run build
```

## Лицензия

MIT — см. [LICENSE](LICENSE).
