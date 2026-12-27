# The screens, built and served as files by nginx, which passes /api on to the
# gateway (nginx.conf). The addresses are those of compose.yaml.
FROM node:24-alpine AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
# Only the build: the types and the tests, which also read files outside this
# folder, are left to the CI.
RUN npx vite build

# This variant of nginx runs without root and listens on 8080.
FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /build/dist /usr/share/nginx/html
