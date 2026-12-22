export const maxMaterial = 3_000_000;
export const materialSlots = 20;

export function cleanMaterialName(name: string) {
  const value = name.trim().normalize("NFC");
  if (
    !/^[\p{L}\p{N} _()-][\p{L}\p{N} _().-]{0,111}\.(pdf|png|jpe?g)$/iu.test(
      value,
    )
  )
    return null;
  return value;
}
