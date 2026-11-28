# Cart

The `Cart` class lives in `src/cart.js`.

<!-- Comments like this one are notes for people; Claude never sees them. -->

## adding items

### puts a new item in the cart

`new Cart().add('apple', 50)` leaves one line in `items`: sku `apple`,
price 50, qty 1.

### merges the same sku into one line

Adding `apple` twice with qty 1 and then qty 2 leaves a single line with qty 3.

### rejects a quantity of zero or less

`add('apple', 50, 0)` throws, and so does a negative quantity.

## totals

### sums price times quantity

A cart with 2 × apple at 50 and 1 × pear at 120 totals 220.

### applies a discount code

`total('SAVE10')` takes 10% off the total, rounded down to whole cents.

## todo: free shipping over $50

## skip: currency conversion

Totals convert to the shopper's currency.
