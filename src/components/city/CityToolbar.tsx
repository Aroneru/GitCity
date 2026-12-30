import { PixelIcon, type IconName } from '@/components/ui/PixelIcon';

interface CityToolbarProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onShare: () => void;
  onExport: () => void;
  onToggleRain: () => void;
  rain: boolean;
  exporting: boolean;
  /** A short confirmation, e.g. "Link copied". */
  message: string | null;
}

/** The city's controls: over a corner of the street on wide screens, in a bar of their own below it on phones. */
export function CityToolbar({ onZoomIn, onZoomOut, onReset, onShare, onExport, onToggleRain, rain, exporting, message }: CityToolbarProps) {
  return (
    <div className="relative sm:absolute sm:bottom-3 sm:right-3">
      <p
        role="status"
        className={message ? 'absolute bottom-full right-3 z-30 mb-2 w-max max-w-[calc(100vw-1.5rem)] border-2 border-night-600 bg-night-900/95 px-3 py-2 font-dot text-sm text-paper sm:right-0' : 'sr-only'}
      >
        {message}
      </p>
      <div
        role="toolbar"
        aria-label="City controls"
        className="flex justify-center gap-1 border-t-2 border-night-600 bg-night-900/90 p-1 sm:border-2"
      >
        <ToolButton icon="plus" label="Zoom in (+)" onClick={onZoomIn} />
        <ToolButton icon="minus" label="Zoom out (−)" onClick={onZoomOut} />
        <ToolButton icon="fit" label="Reset the view (0)" onClick={onReset} />
        <ToolButton icon="umbrella" label="Rain" onClick={onToggleRain} pressed={rain} />
        <ToolButton icon="link" label="Share a link to this city" onClick={onShare} />
        <ToolButton icon="download" label={exporting ? 'Saving the PNG…' : 'Save the whole street as a PNG'} onClick={onExport} disabled={exporting} />
      </div>
    </div>
  );
}

function ToolButton({
  icon,
  label,
  onClick,
  disabled,
  pressed,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** For toggles: whether it is on. */
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-10 w-10 items-center justify-center text-paper transition-colors hover:bg-night-700 hover:text-neon-amber focus-visible:outline-2 focus-visible:outline-neon-cyan disabled:opacity-50 aria-pressed:bg-night-700 aria-pressed:text-neon-cyan motion-reduce:transition-none"
    >
      <PixelIcon name={icon} />
    </button>
  );
}
