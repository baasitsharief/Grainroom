import { useRef, useState } from 'react';
import { BookmarkPlus, Download, Trash2, Upload } from 'lucide-react';
import type { PresetV1 } from '../types/preset';

interface RecipesPanelProps {
  recipes: PresetV1[];
  activePresetId: string | null;
  onSaveCurrentAsRecipe: (name: string) => void;
  onApplyRecipe: (recipe: PresetV1) => void;
  onDeleteRecipe: (id: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export function RecipesPanel({
  recipes,
  activePresetId,
  onSaveCurrentAsRecipe,
  onApplyRecipe,
  onDeleteRecipe,
  onExportBackup,
  onImportBackup,
}: RecipesPanelProps) {
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim() || `Recipe ${recipes.length + 1}`;
    onSaveCurrentAsRecipe(trimmed);
    setName('');
  };

  return (
    <div className="flex flex-col gap-2.5 px-3 py-2.5">
      <form onSubmit={handleSave} className="flex items-center gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name current look…"
          className="h-9 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-2.5 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none"
        />
        <button
          type="submit"
          className="flex h-9 shrink-0 items-center gap-1 rounded-md bg-neutral-100 px-3 text-xs font-semibold text-black active:bg-neutral-300"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          <span>Save</span>
        </button>
      </form>

      <div className="flex items-center justify-between text-[11px] text-neutral-500">
        <span>{recipes.length} saved {recipes.length === 1 ? 'look' : 'looks'}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            disabled={recipes.length === 0}
            className="flex items-center gap-1 rounded px-1.5 py-1 text-neutral-300 hover:bg-neutral-900 disabled:opacity-30"
          >
            <Download className="h-3 w-3" />
            <span>Backup JSON</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1 rounded px-1.5 py-1 text-neutral-300 hover:bg-neutral-900"
          >
            <Upload className="h-3 w-3" />
            <span>Import</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportBackup(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {recipes.length === 0 ? (
        <p className="py-3 text-center text-[11px] text-neutral-500">
          Dial in your edits and save them here as a reusable one-tap Recipe. Crop &amp; borders stay per-photo.
        </p>
      ) : (
        <div className="no-scrollbar flex max-h-24 gap-2 overflow-x-auto pb-0.5">
          {recipes.map((recipe) => {
            const active = recipe.id === activePresetId;
            return (
              <div
                key={recipe.id}
                className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-2 ${
                  active ? 'border-neutral-100 bg-neutral-900' : 'border-neutral-800 bg-neutral-950'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onApplyRecipe(recipe)}
                  className="text-left"
                >
                  <div className="text-xs font-medium text-neutral-100">{recipe.name}</div>
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                    {recipe.source === 'ai_cached' ? 'AI Cached' : 'Recipe'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRecipe(recipe.id)}
                  className="ml-1 rounded p-1 text-neutral-500 hover:text-red-400"
                  aria-label={`Delete ${recipe.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
