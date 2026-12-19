export function Selector<T extends string | number>({
  label,
  options,
  value,
  choose,
}: {
  label: string;
  options: readonly [readonly [T, string], readonly [T, string]];
  value: T;
  choose: (i: T) => void;
}) {
  const index = options.findIndex(([id]) => id === value);
  return (
    <div className="switcher" role="group" aria-label={label}>
      <i style={{ transform: "translateX(" + index * 100 + "%)" }} />
      {options.map(([id, option], i) => (
        <button
          key={option}
          aria-pressed={index === i}
          onClick={() => choose(id)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
