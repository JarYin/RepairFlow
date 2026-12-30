-- The Dashboard adds up the Payments received between two instants, and the index from
-- 0005 only finds them by Work Order.
CREATE INDEX ON payments (shop_id, received_at);
