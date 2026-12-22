// Visual paths for weapons whose names do not match the legacy tools/ asset names.
const WEAPON_SPRITES = Object.freeze({
  baseball_bat: "shop_items/bat",
  faulty_laser_cannon: "shop_items/lasercannon",
  beenades: "shop_items/beenade",
  firecrackers: "shop_items/firecrackers",
  BOOLESWORD: "shop_items/BOOLESWORD",
  stick: "shop_items/stick",
  bag_of_coins: "shop_items/coinbag",
});

export function weaponSprite(id) {
  return WEAPON_SPRITES[id] || `tools/${id}`;
}
