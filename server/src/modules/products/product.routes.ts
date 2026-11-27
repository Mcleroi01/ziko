import { Router, type RequestHandler } from 'express';
import { parse } from '../../http/validate';
import type { ProductService } from './product.service';
import { createProductSchema, listProductsQuerySchema, updateProductSchema } from './product.types';

export function productRoutes(products: ProductService, requireWrite: RequestHandler): Router {
  const router = Router();

  router.post('/', requireWrite, async (req, res) => {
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

  router.put<{ id: string }>('/:id', requireWrite, async (req, res) => {
    res.json(await products.update(req.params.id, parse(updateProductSchema, req.body)));
  });

  router.delete<{ id: string }>('/:id', requireWrite, async (req, res) => {
    await products.archive(req.params.id);
    res.status(204).end();
  });

  return router;
}
