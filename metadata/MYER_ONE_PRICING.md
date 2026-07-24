# Myer One Member Pricing

A third price (beyond list & sale) shown to shoppers and charged only to logged-in
Myer One members — built cache-friendly for the PWA storefront.

## The two hard facts this design works around

1. **SFCC's price model is not customer-aware** — you cannot make a price book
   "active only for a customer group." So the member price is never an assigned
   active price book.
2. **Product/search API responses are edge-cached** in headless. Personalizing
   price per customer breaks that cache. So the product & search APIs stay
   **impersonal**; personalization happens only at the **basket**.

## Core principle: one price book, consumed two ways

The `myer-one-prices` price book is the single source of truth, read via
`myerOnePriceHelper.getMyerOnePrice()` in both places — so displayed and charged
prices can never drift.

| Concern | Mechanism | Personalized? | Cacheable? |
|---------|-----------|---------------|------------|
| **Display** (guest teaser + member shown price) | `c_myerOnePrice` added to product & search responses | No | ✅ Yes |
| **Charge** (actual selling price) | Custom promotion (`Myer_One` group) → basket price adjustment | Yes (per session) | n/a (basket) |

## Membership — one source of truth

`Profile.custom.isMyerOne` (boolean) drives **everything**:
- Exposed to the FE as `c_isMyerOne` on the Shopper Customers API → FE knows whether to present member pricing.
- The **`Myer_One` customer group is rule-based** on this attribute → qualifies the member-price promotion.

Set `isMyerOne = true` when an account is linked to Myer One (account-linking flow / job).

## What was built

### Backend — `app_custom_cartridge`
| File | Role |
|------|------|
| `scripts/helpers/myerOnePriceHelper.js` | Reads member price book **without** making it the active price (applicable-price-books override + restore). Single source of truth. |
| `scripts/hooks/product/productHooks.js` | Adds `c_myerOnePrice` / `c_hasMyerOnePrice` to **PDP** responses. |
| `scripts/hooks/search/productSearchHooks.js` | Adds the same to **PLP / search tiles**. |
| `scripts/promotions/myerOneMemberPrice.js` | Custom promotion discount → amount-off down to the member price at the basket. |

### Config — `metadata/site_template`
| File | Role |
|------|------|
| `pricebooks/myer-one-prices.xml` | The member price book (sparse; **not** site-assigned). |
| `meta/system-objecttype-extensions.xml` | `Profile.isMyerOne` attribute. |
| `sites/RefArch/customer-groups.xml` | `Myer_One` rule-based group. |
| `sites/RefArch/promotions.xml` | `myer-one-member-price` custom product promotion. |
| `sites/RefArch/campaigns.xml` | Assigns the promotion to the `Myer_One` group. |

## SCAPI request flow

```
GET  product-search            -> hits carry c_myerOnePrice   (impersonal, cached)
GET  products/{id}             -> product carries c_myerOnePrice (impersonal, cached)
GET  customers/{id}            -> c_isMyerOne                  (per customer)
POST baskets + add item        -> Myer One promo applies member price for members
                                  (line item priceAdjustment = authoritative charge)
```

## FE / PWA Kit decision tree

```
effectivePrice(product, isMyerOneMember):
  regular = product.price                       // list/sale, as today
  member  = product.c_myerOnePrice              // display value, may be absent

  if !member:                                   // product has no member price
     show regular
  else if guest OR !isMyerOneMember:
     show regular as sell price
     show member as TEASER ("Myer One price $X — sign in to unlock")
  else:                                         // logged-in Myer One member
     show member as sell price, strike-through regular

Cart / checkout:
  ALWAYS display the basket line item's charged price (promotion-adjusted).
  Never compute the charged amount on the FE — the basket is authoritative.
```

`isMyerOneMember` = shopper is authenticated (SLAS registered) **and** `c_isMyerOne === true`.

## Deployment steps

1. Import `metadata/site_template/` (Site Import & Export or `sfcc-ci`).
2. Populate `myer-one-prices` with real product prices (or via price feed).
3. Configure the `Myer_One` group **rule** in BM: `isMyerOne == true`.
4. Complete the **custom promotion** wiring in BM: promotion `myer-one-member-price`
   → Discount → **Custom** → reference
   `app_custom_cartridge/cartridge/scripts/promotions/myerOneMemberPrice.js`.
5. Ensure `app_custom_cartridge` is on the site cartridge path.
6. **Whitelist the SCAPI hooks** (allowed-hooks config):
   ```json
   {
     "hooks": {
       "shopperProducts": ["dw.ocapi.shop.product.modifyGETResponse"],
       "shopperSearch":   ["dw.ocapi.shop.product_search.modifyGETResponse"]
     }
   }
   ```

## ⚠️ Verify before production

- **Custom-promotion callback contract** — SFCC has no OOTB price-book discount;
  the member price is a custom promotion. Confirm the custom-discount wiring /
  callback signature for your platform version and adjust
  `myerOneMemberPrice.js`'s exported entry point if needed.
- **`c_` attributes on search hits** — more constrained than on product docs.
  Confirm `c_myerOnePrice` serializes on hits; if not, denormalize the member
  price into a returnable product attribute (job) and surface it through search.
- **Price book must be online but NOT site-assigned** — assigning it would make
  the member price the active price for guests.
- **Performance** — the search hook loads each hit's product to read the member
  price. Fine for a page of tiles; monitor on large page sizes and cache/batch if
  needed.
