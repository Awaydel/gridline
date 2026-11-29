import React, { useRef } from 'react';
import { Database, Upload } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  onLoadSamples: () => void;
  onFileUpload: (files: FileList) => void;
  activeTable: string | null;
  engineVersion: string;
  isLoading: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  onLoadSamples,
  onFileUpload,
  activeTable,
  engineVersion,
  isLoading,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFileUpload(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <header className="h-12 border-b border-zinc-200 bg-white px-4 flex items-center justify-between shrink-0 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <BrandLogo className="w-6 h-6 shrink-0" />
          <span className="font-semibold text-sm tracking-tight text-zinc-900">Gridline</span>
        </div>
        <div className="h-3.5 w-[1px] bg-zinc-200 hidden sm:block" />
        <span className="text-xs text-zinc-500 hidden sm:inline truncate">
          Анализ таблиц, очистка и SQL в браузере
        </span>
        {activeTable && (
          <span className="hidden lg:inline-flex items-center px-2 py-0.5 bg-zinc-100 rounded border border-zinc-200 text-[11px] text-zinc-700 font-mono">
            {activeTable}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onLoadSamples}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
          title="Загрузить демонстрационные таблицы заказов и клиентов"
        >
          <Database className="w-3.5 h-3.5 text-zinc-500" />
          <span>Примеры данных</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.json,.ndjson,.tsv,.txt"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white transition-colors cursor-pointer disabled:opacity-50"
          title="Загрузить свой файл CSV или JSON с компьютера"
        >
          <Upload className="w-3.5 h-3.5 text-zinc-300" />
          <span>Открыть CSV / JSON</span>
        </button>

        <div className="h-3.5 w-[1px] bg-zinc-200 mx-0.5 hidden md:block" />

        <div
          className="hidden md:flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono pl-0.5"
          title="Все данные обрабатываются локально в памяти браузера"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 inline-block" />
          <span>Локально · DuckDB{engineVersion ? ` ${engineVersion}` : ''}</span>
        </div>
      </div>
    </header>
  );
};
