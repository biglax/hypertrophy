#!/usr/bin/env python3
"""Build foods.js from the USDA FoodData Central SR Legacy CSV export.

Source: https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
USDA FoodData Central is public domain (CC0). Values are per 100 g.

Usage:
  python3 tools/build-foods.py /path/to/FoodData_Central_sr_legacy_food_csv_2018-04
"""
import csv, json, sys, collections

SRC = sys.argv[1]

descs = {}
with open(f"{SRC}/food.csv", newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        descs[row["fdc_id"]] = row["description"].strip()

nut = collections.defaultdict(dict)
with open(f"{SRC}/food_nutrient.csv", newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        nid = row["nutrient_id"]
        if nid in ("1003", "1004", "1005", "1008", "2047", "2048"):
            try:
                nut[row["fdc_id"]][nid] = float(row["amount"])
            except ValueError:
                pass


def macros(fid):
    n = nut.get(fid, {})
    kcal = n.get("1008", n.get("2047", n.get("2048")))
    if kcal is None or "1003" not in n or "1004" not in n or "1005" not in n:
        return None
    return (
        int(round(kcal)),
        round(n["1003"], 1),
        round(n["1005"], 1),
        round(n["1004"], 1),
    )


# Friendly shortlist: (display name, fdc_id, serving label, serving grams)
COMMON = [
    ("Ribeye steak, cooked", "174702", "1 steak", 250),
    ("Porterhouse steak, cooked", "168716", "1 steak", 300),
    ("Sirloin steak, cooked", "168635", "1 steak", 250),
    ("Beef mince 80/20, cooked", "171797", "1 serve", 150),
    ("Beef burger patty, cooked", "171793", "1 patty", 100),
    ("Chicken breast, roasted", "171477", "1 breast", 170),
    ("Chicken thigh, roasted", "172388", "1 thigh", 90),
    ("Chicken, fried", "171476", "1 piece", 140),
    ("Bacon, pan-fried", "168322", "1 rasher", 30),
    ("Pork chop, cooked", "167838", "1 chop", 200),
    ("Lamb leg, roasted", "174405", "1 serve", 200),
    ("Lamb chop, grilled", "172589", "1 chop", 120),
    ("Salmon, cooked", "175168", "1 fillet", 170),
    ("Tuna, canned in water", "171986", "1 can", 95),
    ("Shrimp, cooked", "175180", "100 g", 100),
    ("White fish (cod), cooked", "175178", "1 fillet", 150),
    ("Egg, whole", "171287", "1 egg", 50),
    ("Ham, sliced", "173864", "1 slice", 30),
    ("Sausage, pork, cooked", "174578", "1 sausage", 70),
    ("Tofu, firm", "172448", "100 g", 100),
    ("Whey protein powder", "173180", "1 scoop", 30),
    ("Protein bar", "173158", "1 bar", 60),
    ("Milk, full cream", "171265", "1 cup", 250),
    ("Milk, skim", "171269", "1 cup", 250),
    ("Greek yoghurt, plain nonfat", "171312", "1 tub", 170),
    ("Greek yoghurt, plain whole", "171304", "1 tub", 170),
    ("Cheddar cheese", "170899", "1 slice", 21),
    ("Cottage cheese", "172179", "1 serve", 100),
    ("Butter", "173410", "1 tsp", 5),
    ("Oats, cooked", "171675", "1 bowl", 200),
    ("Peanut butter", "172470", "1 tbsp", 16),
    ("Almonds", "170567", "1 handful", 30),
    ("Granola", "171646", "1 serve", 50),
    ("Ice cream, vanilla", "167575", "1 scoop", 66),
    ("White rice, cooked", "168878", "1 cup", 158),
    ("Brown rice, cooked", "169704", "1 cup", 195),
    ("Pasta, cooked", "169737", "1 cup", 140),
    ("White bread", "174924", "1 slice", 30),
    ("Wholemeal bread", "172688", "1 slice", 30),
    ("Potato, baked", "170030", "1 potato", 200),
    ("Sweet potato, baked", "168483", "1 potato", 150),
    ("Tortilla, flour", "167535", "1 tortilla", 45),
    ("Baked beans, canned", "175185", "1 tin", 220),
    ("Chickpeas, cooked", "173757", "1 cup", 164),
    ("Lentils, cooked", "172421", "1 cup", 198),
    ("Corn, raw", "169998", "1 cob", 90),
    ("Hummus", "174289", "1 tbsp", 15),
    ("Olive oil", "171413", "1 tbsp", 14),
    ("Banana", "173944", "1 medium", 118),
    ("Apple", "171688", "1 medium", 180),
    ("Orange", "169097", "1 medium", 130),
    ("Strawberries", "167762", "1 cup", 150),
    ("Broccoli", "170379", "1 cup", 90),
    ("Spinach", "168462", "1 cup", 30),
    ("Lettuce", "169249", "1 cup", 47),
    ("Tomato", "170457", "1 medium", 120),
    ("Avocado", "171705", "1/2 avocado", 75),
    ("Capsicum", "170379x", "1 medium", 120),  # placeholder, fixed below
    ("Cucumber", "168409", "1 cup", 100),
    ("Carrot", "170393", "1 medium", 60),
    ("Big Mac", "170720", "1 burger", 215),
    ("Hot chips (fast food)", "170698", "1 medium serve", 110),
    ("Cheese pizza slice", "170317", "1 slice", 100),
    ("Beef burrito", "172038", "1 burrito", 300),
    ("Beef taco (soft)", "170763", "1 taco", 100),
    ("Lasagna, restaurant", "169850", "1 serve", 300),
    ("Fish fillet, battered and fried", "169846", "1 fillet", 150),
    ("Chicken parmigiana", "169858", "1 serve", 350),
    ("Pork ribs, roasted", "169178", "1 serve", 200),
    ("Beer", "168746", "1 stubby (375 ml)", 375),
    ("Red wine", "173190", "1 glass (150 ml)", 150),
    ("Coffee, black", "171890", "1 cup", 240),
    ("Espresso", "171891", "1 shot", 30),
    ("Cola", "174852", "1 can (375 ml)", 375),
    ("Orange juice", "169098", "1 glass (250 ml)", 250),
]
# fix the capsicum id
COMMON = [(n, "170427" if n == "Capsicum" else fid, s, g) for (n, fid, s, g) in COMMON]

common = []
missing = []
for name, fid, serve, grams in COMMON:
    m = macros(fid)
    if not m:
        missing.append((name, fid))
        continue
    k, p, c, f = m
    common.append({"n": name, "k": k, "p": p, "c": c, "f": f, "s": [serve, grams]})

# Full searchable list
foods = []
for fid, desc in descs.items():
    m = macros(fid)
    if not m:
        continue
    k, p, c, f = m
    if k <= 0:
        continue
    foods.append([desc, k, p, c, f])
foods.sort(key=lambda r: r[0].lower())

# compact text table: one food per line, name|kcal|protein|carbs|fat (all per 100 g, macros rounded)
rows = []
for desc, k, p, c, f in foods:
    safe = desc.replace("|", "/").replace("\n", " ")
    rows.append(f"{safe}|{k}|{int(round(p))}|{int(round(c))}|{int(round(f))}")
table = "\n".join(rows).replace("\\", "\\\\").replace("`", "'").replace("${", "$ {")

out = []
out.append("// USDA FoodData Central, SR Legacy (April 2018 export). Public domain (CC0).")
out.append("// Values are per 100 g. Generated by tools/build-foods.py; do not edit by hand.")
out.append("export const FOOD_SOURCE = 'USDA FoodData Central, SR Legacy (2018)';")
out.append("export const COMMON = " + json.dumps(common, separators=(",", ":")) + ";")
out.append("export const FOODS_RAW = `" + table + "`;")
out.append("export const FOODS = FOODS_RAW.split('\\n').map((line) => {")
out.append("  const a = line.split('|');")
out.append("  return [a[0], +a[1], +a[2], +a[3], +a[4]];")
out.append("});")
open("foods.js", "w", encoding="utf-8").write("\n".join(out) + "\n")

print("common:", len(common), "all foods:", len(foods), "missing:", missing)
import os
print("foods.js bytes:", os.path.getsize("foods.js"))
