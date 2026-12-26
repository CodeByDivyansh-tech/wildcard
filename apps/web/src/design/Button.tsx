import { forwardRef, type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./Icon";

/** primary = the one main action (ink). party (rani) = playing together: Game Party, and Play with friends on the homepage. */
type Variant = "primary" | "party" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-primary text-primary-ink lip-primary hover:opacity-90",
  party: "bg-rani text-rani-ink lip-rani hover:brightness-[1.06]",
  outline: "bg-surface text-ink border border-line-strong lip-line hover:bg-surface-2",
  ghost: "bg-transparent text-ink hover:bg-surface-2",
  danger: "bg-danger text-white hover:opacity-95",
};

const sizes: Record<Size, string> = {
  sm: "h-10 px-3.5 text-sm gap-1.5 rounded-control",
  md: "h-12 px-5 text-base gap-2 rounded-control",
  lg: "h-14 px-7 text-base gap-2.5 rounded-card",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  full?: boolean;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "outline", size = "md", icon, iconRight, loading, full, className, children, disabled, ...rest },
  ref,
) {
  const iconSize = size === "lg" ? 22 : size === "sm" ? 16 : 18;
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "press font-display inline-flex items-center justify-center font-bold whitespace-nowrap select-none",
        "disabled:opacity-45 disabled:shadow-none",
        variants[variant],
        sizes[size],
        full && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="anim-spin inline-block rounded-full border-2 border-current border-t-transparent" style={{ width: iconSize, height: iconSize }} />
      ) : (
        icon && <Icon className="shrink-0" name={icon} size={iconSize} />
      )}
      {children}
      {iconRight && !loading && <Icon className="shrink-0" name={iconRight} size={iconSize} />}
    </button>
  );
});

export function IconButton({
  icon,
  label,
  className,
  size = 44,
  ...rest
}: { icon: IconName; label: string; size?: number; ref?: Ref<HTMLButtonElement> } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cn(
        "press inline-flex items-center justify-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink",
        className,
      )}
      style={{ width: size, height: size }}
      {...rest}
    >
      <Icon className="shrink-0" name={icon} size={Math.round(size * 0.45)} />
    </button>
  );
}
