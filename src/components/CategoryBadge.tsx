import { categoryColorClass } from "@/lib/category-color";
import { cn } from "@/lib/utils";

/** An item's category as a coloured pill. Renders nothing for an item with no category. */
export function CategoryBadge({
  category,
  className,
}: {
  category: string;
  className?: string;
}) {
  const name = category.trim();
  if (!name) return null;
  return (
    <span
      className={cn(
        "inline-block max-w-40 shrink-0 truncate rounded-full px-2 py-0.5 text-xs font-medium text-white",
        categoryColorClass(name),
        className,
      )}
    >
      {name}
    </span>
  );
}
