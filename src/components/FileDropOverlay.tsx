import React from 'react';
import { UploadCloud } from 'lucide-react';

interface FileDropOverlayProps {
  isDragging: boolean;
}

export const FileDropOverlay: React.FC<FileDropOverlayProps> = ({ isDragging }) => {
  if (!isDragging) return null;

  return (
    <div className="fixed inset-0 z-50 bg-white/85 flex items-center justify-center pointer-events-none border-2 border-dashed border-blue-600 m-2 rounded">
      <div className="bg-white px-6 py-5 rounded border border-zinc-200 shadow-sm text-center flex flex-col items-center">
        <UploadCloud className="w-8 h-8 text-blue-600 mb-2" />
        <p className="text-sm font-medium text-zinc-900">Отпустите CSV или JSON файлы</p>
        <p className="text-xs text-zinc-500 mt-1 font-mono">
          Таблицы создаются локально в DuckDB-Wasm без отправки на сервер
        </p>
      </div>
    </div>
  );
};
