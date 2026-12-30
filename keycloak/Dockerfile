# The identity provider of production (compose.production.yaml, ADR 0037). In
# development, compose.yaml runs the image of Keycloak itself, with start-dev.
FROM quay.io/keycloak/keycloak:26.8.3 AS build
ENV KC_DB=postgres KC_HEALTH_ENABLED=true
COPY themes/pedimova /opt/keycloak/themes/pedimova
# What does not change from one start to another is settled here, and the server
# starts faster and without writing to its own files.
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.3
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY realm/pedimova-realm.json /opt/keycloak/data/import/
COPY production.sh /opt/keycloak/bin/production.sh
ENTRYPOINT ["bash", "/opt/keycloak/bin/production.sh"]
