import { Router } from 'express';
import { parse } from '../../http/validate';
import type { ProductService } from './product.service';
import { createProductSchema, listProductsQuerySchema } from './product.types';

export function productRoutes(products: ProductService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const input = parse(createProductSchema, req.body);
    const product = await products.create(input);
    res.status(201).json(product);
  });

  router.get('/', async (req, res) => {
    const { search } = parse(listProductsQuerySchema, req.query);
    res.json(await products.list(search));
  });

  router.get('/:id', async (req, res) => {
    res.json(await products.getById(req.params.id));
  });

  return router;
}
