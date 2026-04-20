export const ANIMAL_DEFS = {
  pig_baby: {
    id: 'pig_baby',
    displayName: 'Piglet',
    adultType: 'pig',
    growDays: 3,
    spriteKey: 'pig_baby',
    frameW: 16, frameH: 16,
    shopPrice: 120,
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  pig: {
    id: 'pig',
    displayName: 'Pig',
    adultType: null,
    growDays: null,
    spriteKey: 'pig',
    frameW: 20, frameH: 20,
    product: { itemId: 'truffle', cooldownDays: 2 },
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  chicken_baby: {
    id: 'chicken_baby',
    displayName: 'Chick',
    adultType: 'chicken',
    growDays: 2,
    spriteKey: 'chicken_baby',
    frameW: 16, frameH: 16,
    shopPrice: 80,
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  chicken: {
    id: 'chicken',
    displayName: 'Chicken',
    adultType: null,
    growDays: null,
    spriteKey: 'chicken',
    frameW: 16, frameH: 16,
    product: { itemId: 'egg', cooldownDays: 1 },
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
};

export const ANIMAL_BY_ID = Object.fromEntries(
  Object.values(ANIMAL_DEFS).map(a => [a.id, a])
);

export const BABY_ANIMAL_IDS = Object.values(ANIMAL_DEFS)
  .filter(a => a.adultType)
  .map(a => a.id);

