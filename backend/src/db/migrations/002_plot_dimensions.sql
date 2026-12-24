-- Plot width and length in feet. Used to draw the plot to scale on the map and to show "30 x 40 ft" on listings.
-- Optional: flats and farm land can leave them empty. area_sqft stays the figure used for search and price per sq ft.
ALTER TABLE properties
  ADD COLUMN width_ft  DOUBLE PRECISION CHECK (width_ft  > 0),
  ADD COLUMN length_ft DOUBLE PRECISION CHECK (length_ft > 0);
