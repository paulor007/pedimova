import { cn } from "../../../lib/cn";
import { PERIOD, PERIODS, type Period } from "./period";

type PeriodChoiceProps = Readonly<{
  value: Period;
  onChange: (period: Period) => void;
}>;

/** The period of the indicators: one choice, all of them in sight. */
export function PeriodChoice({ value, onChange }: PeriodChoiceProps) {
  return (
    <fieldset>
      <legend className="sr-only">Período</legend>
      <div className="flex w-fit gap-1 rounded-control border border-line-strong p-1">
        {PERIODS.map((period) => (
          <label
            key={period}
            className={cn(
              "flex min-h-11 cursor-pointer items-center rounded-control px-3 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent lg:min-h-9",
              period === value
                ? "bg-accent/15 font-medium text-accent"
                : "text-fg-muted hover:text-fg",
            )}
          >
            <input
              type="radio"
              name="periodo"
              value={period}
              checked={period === value}
              onChange={() => onChange(period)}
              className="sr-only"
            />
            {PERIOD[period].label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
