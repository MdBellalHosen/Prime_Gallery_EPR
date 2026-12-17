-- Nothing reads this: a batch without rows is finished.
ALTER TABLE "delete_batches" DROP COLUMN "restored_at";

-- CreateEnum
CREATE TYPE "attribute_kind" AS ENUM ('material', 'sole', 'occasion', 'season');

-- CreateEnum
CREATE TYPE "gender" AS ENUM ('men', 'women', 'boys', 'girls', 'kids', 'unisex');

-- CreateEnum
CREATE TYPE "pair_status" AS ENUM ('available', 'display', 'reserved', 'damaged', 'mismatched', 'repair', 'claim');

-- CreateEnum
CREATE TYPE "movement_type" AS ENUM ('opening', 'adjust');

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "label_height" INTEGER NOT NULL DEFAULT 25,
ADD COLUMN     "label_width" INTEGER NOT NULL DEFAULT 50;

-- CreateTable
CREATE TABLE "brands" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "parent_id" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "colours" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "code" TEXT NOT NULL,
    "hex" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "colours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_charts" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "size_charts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sizes" (
    "id" TEXT NOT NULL,
    "chart_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "uk" TEXT,
    "us" TEXT,
    "cm" TEXT,
    "sort" INTEGER NOT NULL,

    CONSTRAINT "sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attributes" (
    "id" TEXT NOT NULL,
    "kind" "attribute_kind" NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "gender" "gender" NOT NULL,
    "brand_id" TEXT,
    "category_id" TEXT,
    "size_chart_id" TEXT NOT NULL,
    "material_id" TEXT,
    "sole_id" TEXT,
    "occasion_id" TEXT,
    "season_id" TEXT,
    "heel_height" DECIMAL(4,1),
    "purchase_price" DECIMAL(12,2),
    "mrp" DECIMAL(12,2),
    "sale_price" DECIMAL(12,2) NOT NULL,
    "min_price" DECIMAL(12,2),
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_colours" (
    "id" TEXT NOT NULL,
    "article_id" TEXT NOT NULL,
    "colour_id" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "article_colours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_images" (
    "id" TEXT NOT NULL,
    "article_colour_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variants" (
    "id" TEXT NOT NULL,
    "article_colour_id" TEXT NOT NULL,
    "size_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "sale_price" DECIMAL(12,2),
    "reorder_level" INTEGER NOT NULL DEFAULT 1,
    "average_cost" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_balances" (
    "variant_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "status" "pair_status" NOT NULL,
    "pairs" INTEGER NOT NULL,

    CONSTRAINT "stock_balances_pkey" PRIMARY KEY ("variant_id","location_id","status")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "variant_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "status" "pair_status" NOT NULL,
    "type" "movement_type" NOT NULL,
    "pairs" INTEGER NOT NULL,
    "unit_cost" DECIMAL(12,2),
    "actor_id" TEXT,
    "actor_name" TEXT NOT NULL,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "brands_name_en_key" ON "brands"("name_en");

-- CreateIndex
CREATE UNIQUE INDEX "categories_parent_id_name_en_key" ON "categories"("parent_id", "name_en");

-- CreateIndex
CREATE UNIQUE INDEX "colours_name_en_key" ON "colours"("name_en");

-- CreateIndex
CREATE UNIQUE INDEX "colours_code_key" ON "colours"("code");

-- CreateIndex
CREATE UNIQUE INDEX "size_charts_name_en_key" ON "size_charts"("name_en");

-- CreateIndex
CREATE UNIQUE INDEX "sizes_chart_id_label_key" ON "sizes"("chart_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "attributes_kind_name_en_key" ON "attributes"("kind", "name_en");

-- CreateIndex
CREATE UNIQUE INDEX "articles_number_key" ON "articles"("number");

-- CreateIndex
CREATE INDEX "articles_deleted_at_idx" ON "articles"("deleted_at");

-- CreateIndex
CREATE INDEX "articles_category_id_idx" ON "articles"("category_id");

-- CreateIndex
CREATE INDEX "articles_brand_id_idx" ON "articles"("brand_id");

-- CreateIndex
CREATE UNIQUE INDEX "article_colours_article_id_colour_id_key" ON "article_colours"("article_id", "colour_id");

-- CreateIndex
CREATE UNIQUE INDEX "article_images_key_key" ON "article_images"("key");

-- CreateIndex
CREATE INDEX "article_images_article_colour_id_idx" ON "article_images"("article_colour_id");

-- CreateIndex
CREATE UNIQUE INDEX "variants_sku_key" ON "variants"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "variants_barcode_key" ON "variants"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "variants_article_colour_id_size_id_key" ON "variants"("article_colour_id", "size_id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_name_en_key" ON "branches"("name_en");

-- CreateIndex
CREATE UNIQUE INDEX "locations_branch_id_code_key" ON "locations"("branch_id", "code");

-- CreateIndex
CREATE INDEX "stock_movements_variant_id_at_idx" ON "stock_movements"("variant_id", "at");

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "colours" ADD CONSTRAINT "colours_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_charts" ADD CONSTRAINT "size_charts_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sizes" ADD CONSTRAINT "sizes_chart_id_fkey" FOREIGN KEY ("chart_id") REFERENCES "size_charts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attributes" ADD CONSTRAINT "attributes_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_size_chart_id_fkey" FOREIGN KEY ("size_chart_id") REFERENCES "size_charts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "attributes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_sole_id_fkey" FOREIGN KEY ("sole_id") REFERENCES "attributes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_occasion_id_fkey" FOREIGN KEY ("occasion_id") REFERENCES "attributes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "attributes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_colours" ADD CONSTRAINT "article_colours_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_colours" ADD CONSTRAINT "article_colours_colour_id_fkey" FOREIGN KEY ("colour_id") REFERENCES "colours"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_images" ADD CONSTRAINT "article_images_article_colour_id_fkey" FOREIGN KEY ("article_colour_id") REFERENCES "article_colours"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variants" ADD CONSTRAINT "variants_article_colour_id_fkey" FOREIGN KEY ("article_colour_id") REFERENCES "article_colours"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variants" ADD CONSTRAINT "variants_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Two main categories may not share a name either. A plain unique index ignores NULL parents.
CREATE UNIQUE INDEX "categories_main_name_key" ON "categories"("name_en") WHERE "parent_id" IS NULL;

-- Exactly one default place per branch.
CREATE UNIQUE INDEX "locations_one_default" ON "locations"("branch_id") WHERE "is_default";

-- Numbers for new articles (PG-M-1001) and for our own barcodes.
CREATE SEQUENCE "article_number_seq" START 1001;
CREATE SEQUENCE "barcode_seq" START 2000000001;

-- Stock movements are append-only. They only go when their shoe is deleted for good.
CREATE FUNCTION "stock_movements_append_only"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM "variants" WHERE "id" = OLD."variant_id") THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'stock_movements is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_movements_no_change"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "stock_movements_append_only"();
