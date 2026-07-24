# Loyalty-Tier Shipping Rules

Implements customer-tier–based shipping for the SCAPI Shopper Baskets flow.

## Rule summary

| Tier | Customer group | Standard delivery | Big & Bulky |
|------|----------------|-------------------|-------------|
| Guest | (Everyone) | $8.99, free ≥ $99 | paid |
| Tier 1 – Myer One | `Myer_One` | $8.99, free ≥ $99 | paid |
| Tier 2 – Silver | `Silver` | $8.99, free ≥ $99 *(benefit TBD)* | paid |
| Tier 3 – Gold | `Gold` | **always free** | paid |
| Tier 4 – Platinum | `Platinum` | **always free** | **always free** |

## How the logic is expressed (no pricing code)

- **$99 free-shipping threshold** for everyone → the `Standard` method **price table**
  (`shipping.xml`): `$8.99` below $99, `$0.00` at/above $99.
- **Gold / Platinum free standard** → promotion `free-standard-shipping`, assigned to the
  `Gold` + `Platinum` groups via the campaign qualifier.
- **Platinum free Big & Bulky** → promotion `free-bigandbulky-shipping`, assigned to `Platinum`.
- Both promotions apply automatically during basket calculation
  (`PromotionMgr.applyDiscounts` → already wired in `calculate.js`). **No custom pricing code.**

The only custom code is method **availability** (not price): the SCAPI shipping hook hides the
`BigAndBulky` method unless the basket contains a product flagged `custom.isBigAndBulky`.

## Files

```
metadata/site_template/
├── meta/system-objecttype-extensions.xml      Product.isBigAndBulky attribute
└── sites/RefArch/
    ├── customer-groups.xml                     Myer_One, Silver, Gold, Platinum (static)
    ├── shipping.xml                            Standard (+ $99 price table), BigAndBulky
    ├── promotions.xml                          free-standard-shipping, free-bigandbulky-shipping
    └── campaigns.xml                           tier → promotion assignments

cartridges/app_custom_cartridge/
├── hooks.json                                  registers the shipping methods hook
└── cartridge/scripts/hooks/shipping/shippingHooks.js
```

> Site id is assumed to be **`RefArch`** (from the integration tests). Rename the
> `sites/RefArch` folder if your target site id differs.

## Deployment steps

1. **Import metadata** — zip `site_template/` and import via
   *Administration → Site Development → Site Import & Export* (or `sfcc-ci instance:import`).
2. **Deploy the cartridge** — ensure `app_custom_cartridge` is in the site's cartridge path.
3. **Assign customers to groups** — groups are static; assign members in
   *Merchant Tools → Customers → Customer Groups*, or via the Customer API.
4. **Whitelist the SCAPI hook** — in the Shopper Baskets API allowed-hooks config, add:
   ```json
   { "hooks": { "shopperBaskets": ["dw.ocapi.shop.basket.shippingMethods.modifyGETResponse"] } }
   ```
   Without this, SCAPI will not execute the Big & Bulky availability filter.

## SCAPI flow that exercises this

1. `POST /checkout/shopper-baskets/.../baskets` + add items (shopper authenticated via SLAS).
2. Set the shipping address on the shipment.
3. `GET .../shipments/{sid}/shipping-methods` → applicable methods
   (customer-group restrictions + the B&B availability hook applied here).
4. `PUT .../shipments/{sid}/shipping-method` → basket recalculates →
   price table + tier promotions applied automatically.

## ⚠️ Open items / verify before production

- **Silver (Tier 2) benefit is undefined** — currently falls back to the baseline
  ($8.99, free ≥ $99). Add a campaign assignment for the `Silver` group once the rule is known.
- **XML schema validation** — `shipping.xml`, `promotions.xml`, and `campaigns.xml` element
  shapes are schema/version sensitive. Recommended: import as a starting point, verify in
  Business Manager, then re-export to lock the exact shapes your instance expects.
- **Shipping hook extension-point name** — confirm
  `dw.ocapi.shop.basket.shippingMethods.modifyGETResponse` against the OCAPI/SCAPI hook
  reference for your platform version; adjust `hooks.json` if it differs.
- **Big & Bulky base fee** ($49.99) and **tax classes** are placeholders — set real values.
