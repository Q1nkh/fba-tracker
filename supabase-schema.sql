-- ============================================================
-- FBA货件全链路追踪管理系统 - Supabase 数据库 Schema
-- 使用方式：在 Supabase SQL Editor 中粘贴并执行全部语句
-- ============================================================

-- 1. 创建货件状态枚举类型
CREATE TYPE shipment_status AS ENUM (
  ''created'',         -- 已创建
  ''shipped'',         -- 已发货
  ''arrived_forwarder'', -- 已到货代仓
  ''departed'',        -- ETD 已离港
  ''arrived_port'',    -- ETA 已到港
  ''customs'',         -- 清关中
  ''inland_transit'',  -- 陆运中
  ''container_picked'',-- 已提柜
  ''checked_in''       -- 已入仓
);

-- 2. 创建货件主表
CREATE TABLE shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shipment_id TEXT NOT NULL DEFAULT '''',
  tracking_code TEXT DEFAULT '''',
  po_number TEXT DEFAULT '''',
  sku_list TEXT DEFAULT '''',
  box_count INTEGER DEFAULT 0,
  channel TEXT DEFAULT '''',
  address_book TEXT DEFAULT '''',
  country TEXT DEFAULT '''',
  postal_code TEXT DEFAULT '''',
  weight_volume TEXT DEFAULT '''',
  unit_price NUMERIC(12,2) DEFAULT 0,
  total_cost NUMERIC(12,2) DEFAULT 0,
  handover_date DATE,
  status shipment_status DEFAULT ''created'',
  notes TEXT DEFAULT '''',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. 创建状态变更日志表
CREATE TABLE status_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  status shipment_status NOT NULL,
  actual_date DATE,
  synced_from_forwarder BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. 创建更新时间自动触发器
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER shipments_updated_at
  BEFORE UPDATE ON shipments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- 5. 创建索引
CREATE INDEX idx_shipments_user_id ON shipments(user_id);
CREATE INDEX idx_shipments_status ON shipments(status);
CREATE INDEX idx_shipments_handover_date ON shipments(handover_date DESC);
CREATE INDEX idx_shipments_country ON shipments(country);
CREATE INDEX idx_shipments_channel ON shipments(channel);
CREATE INDEX idx_status_logs_shipment ON status_logs(shipment_id);

-- 6. 启用 RLS（行级安全）
ALTER TABLE shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE status_logs ENABLE ROW LEVEL SECURITY;

-- 7. RLS 策略：用户只能访问自己的货件
CREATE POLICY "Users can view own shipments"
  ON shipments FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own shipments"
  ON shipments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own shipments"
  ON shipments FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own shipments"
  ON shipments FOR DELETE
  USING (auth.uid() = user_id);

-- status_logs 跟随 shipments 的权限
CREATE POLICY "Users can view own status logs"
  ON status_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM shipments
      WHERE shipments.id = status_logs.shipment_id
      AND shipments.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own status logs"
  ON status_logs FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM shipments
      WHERE shipments.id = status_logs.shipment_id
      AND shipments.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete own status logs"
  ON status_logs FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM shipments
      WHERE shipments.id = status_logs.shipment_id
      AND shipments.user_id = auth.uid()
    )
  );

-- 8. 前向同步触发器：插入状态日志时，自动更新 shipments.status
CREATE OR REPLACE FUNCTION sync_shipment_status()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE shipments
  SET status = NEW.status, updated_at = now()
  WHERE id = NEW.shipment_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER status_logs_sync_status
  AFTER INSERT ON status_logs
  FOR EACH ROW EXECUTE FUNCTION sync_shipment_status();
