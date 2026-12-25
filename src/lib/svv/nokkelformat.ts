export const SVV_NOKKEL = "svv_api_key";

/** Bare synlige ASCII-tegn: andre tegn får fetch til å gjengi hele headeren i feilmeldingen. */
export const gyldigNokkelformat = (k: string) => /^[\x21-\x7e]{8,200}$/.test(k);
