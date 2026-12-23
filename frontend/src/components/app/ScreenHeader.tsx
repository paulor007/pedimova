import type { ReactNode } from "react";

import { APP_NAVIGATION_ITEM, type AppModuleId } from "./appNavigation";

type ScreenHeaderProps = {
  /** The module of the screen, for its icon */
  module: AppModuleId;
  /** Name of the record; a list has none, since the top bar names it */
  title?: string;
  /** Beside the title, such as the situation of the record */
  badge?: ReactNode;
  /** What the screen is for, or what identifies the record */
  children?: ReactNode;
  /** The main action of the screen */
  action?: ReactNode;
};

/**
 * Opening of a screen of the internal area: the icon of its module, in the
 * module's color (--domain), what the screen shows and its main action.
 */
export function ScreenHeader({
  module,
  title,
  badge,
  children,
  action,
}: ScreenHeaderProps) {
  const { icon: Icon } = APP_NAVIGATION_ITEM[module];

  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
        <span className="hidden size-11 shrink-0 items-center justify-center rounded-control bg-(--domain)/10 text-(--domain) sm:flex">
          <Icon aria-hidden="true" className="size-5" />
        </span>

        <div className="grid min-w-0 gap-1">
          {title && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="min-w-0 text-2xl font-semibold tracking-tight wrap-anywhere">
                {title}
              </h2>
              {badge}
            </div>
          )}
          {children}
        </div>
      </div>

      {action}
    </header>
  );
}
