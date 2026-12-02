# Mixed fulfillment cartridge

This cartridge extends `plugin_instorepickup` without modifying either it or
`app_storefront_base`.

## Business Manager setup

Create an active USD shipping method with ID `BOSS` (the ID is configured in
`scripts/helpers/fulfillmentHelpers.js`). Set `storePickupEnabled` to `true` on
both `005` (BOPIS) and `BOSS`. The shared flag lets the existing store selector
collect a store for either method. The custom helper keeps BOSS on warehouse
inventory while BOPIS uses the selected store's inventory list. BOSS store
searches deliberately do not filter by store availability.

The store locator searches postal codes using the active storefront locale
country rather than the shopper IP country. This allows a US sandbox test store
to be found from an overseas development location.

The cartridge also supports both the native Store inventory-list association
and the pickup plugin's legacy `inventoryListId` store custom attribute.

Create these String custom attributes on the `Shipment` system object before
using the pickup export data: `fromStoreId`, `storeName`, `pickUpFirstName`,
and `pickUpLastName`. The pickup flow derives the first two from the selected
store. It derives the pickup name from the selected/default/new shipping
address for registered shoppers and from the billing address for guests.
Optional attributes are checked before access so missing metadata does not
break cart rendering; values are exported only after the attributes exist.

For BOSS, the store-locator route deliberately omits the `products` parameter,
so it lists nearby destination stores without applying BOPIS store-stock rules.

Use this cartridge path order:

`app_custom_carter:plugin_instorepickup:app_storefront_base:modules`

If the site already has a project custom cartridge, place this cartridge before
it, and both before `plugin_instorepickup`.

## SalesforcePG_Processor payment processor

The cartridge registers payment and form hooks for the custom processor ID
`SalesforcePG_Processor`. These hooks delegate to SFRA's mock `BASIC_CREDIT`
implementation, allowing new credit-card orders to record
`SalesforcePG_Processor` as their processor ID. This is not a real Salesforce
Payments gateway integration and must be replaced with gateway authorization
and tokenization before use with live payments.
