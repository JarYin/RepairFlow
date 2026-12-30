import { randomUUID } from 'node:crypto';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import type { App } from 'supertest/types.js';
import { PUBLIC_ROUTE } from '../src/actor.js';

// For the tests that walk every route: they are read from the controllers, so one added
// later is in their matrix without anyone remembering to add it.

export interface Route {
  method: 'get' | 'post' | 'put' | 'patch';
  path: string;
  open: boolean;
}

const METHODS = new Map([
  [RequestMethod.GET, 'get'],
  [RequestMethod.POST, 'post'],
  [RequestMethod.PUT, 'put'],
  [RequestMethod.PATCH, 'patch'],
] as const);

const join = (...parts: string[]) =>
  '/' +
  parts
    .flatMap((part) => part.split('/'))
    .filter(Boolean)
    .join('/');

/** Every route of every controller, with its path parameters filled in. */
export function routes(app: INestApplication<App>): Route[] {
  const found: Route[] = [];
  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      const prefix = Reflect.getMetadata(PATH_METADATA, metatype) as string;
      for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
        const handler = metatype.prototype[name] as object;
        const method = METHODS.get(
          Reflect.getMetadata(METHOD_METADATA, handler),
        );
        if (!method) continue;
        const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
        found.push({
          method,
          path: join('api', prefix, path).replace(/:\w+/g, () => randomUUID()),
          open:
            Reflect.hasMetadata(PUBLIC_ROUTE, handler) ||
            Reflect.hasMetadata(PUBLIC_ROUTE, metatype),
        });
      }
    }
  }
  return found;
}

/** The route's name in a test's lists, with its ids taken out again. */
export const keyOf = (route: Route) =>
  `${route.method} ${route.path.replace(/[0-9a-f-]{36}/g, ':id')}`;
