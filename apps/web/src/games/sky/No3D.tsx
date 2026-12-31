export function No3D({ lost }: { lost: boolean }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[#22343f] p-6 text-center text-[#f6f3ea]" role="alert">
      <p className="max-w-sm">{lost ? "The 3D graphics stopped. Close other tabs, choose Performance in the game menu and open the game again." : "Sky Rush needs 3D graphics, and this browser has none. Try Chrome or Safari."}</p>
    </div>
  );
}
