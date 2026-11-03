/** A light beam running around the parent's border. The parent needs `border-beam` (position: relative) and a border radius. */
export function BorderBeam() {
  return (
    <span aria-hidden="true" className="beam">
      <span className="beam-spin" />
    </span>
  );
}
