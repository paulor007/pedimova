import { cn } from "../../lib/cn";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "md" | "lg";

const buttonVariantClasses: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:brightness-110",
  secondary: "border border-line-strong text-fg hover:bg-surface-raised",
  danger: "bg-danger text-on-accent hover:brightness-110",
  ghost: "text-fg-muted hover:bg-surface-raised hover:text-fg",
};

const buttonSizeClasses: Record<ButtonSize, string> = {
  md: "h-11 px-5 text-sm lg:h-10 sm:px-4",
  lg: "h-12 px-7 text-base",
};

export function buttonClasses(
  variant: ButtonVariant,
  size: ButtonSize = "md",
): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-control font-semibold transition active:scale-97",
    "disabled:pointer-events-none disabled:opacity-50",
    buttonVariantClasses[variant],
    buttonSizeClasses[size],
    variant === "primary" && size === "lg" && "shadow-glow",
  );
}

/** Shared look of text inputs, selects and text areas. */
export function fieldControlClasses(invalid: boolean): string {
  return cn(
    "w-full rounded-control border bg-canvas px-3.5 text-sm text-fg transition-colors placeholder:text-fg-muted",
    "hover:border-fg-muted disabled:cursor-not-allowed disabled:opacity-60",
    invalid ? "border-danger" : "border-line-strong",
  );
}

/** On a screen that is touched, the area around the text of a link counts too. */
export const touchAreaClasses =
  "relative pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3.25";

export const textLinkClasses = cn(
  "text-accent underline underline-offset-4 hover:no-underline",
  touchAreaClasses,
);
