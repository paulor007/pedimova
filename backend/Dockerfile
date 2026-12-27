# The image of any service of the backend: compose.yaml gives the folder of the
# service as the context. Only Docker is needed; Java and Maven are in the image
# that builds. The tests are left to ./mvnw verify, which the CI runs.
FROM eclipse-temurin:25-jdk AS build
# Without unzip, mvnw takes Maven in another format, which does not match the
# checksum the project keeps of it.
RUN apt-get update && apt-get install -y --no-install-recommends unzip \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY src src
# The downloads of Maven stay in a cache between builds, out of the image; one
# service at a time writes to it.
RUN --mount=type=cache,target=/root/.m2,sharing=locked \
    ./mvnw -B -ntp -Dmaven.test.skip=true package \
    && java -Djarmode=tools -jar target/*.jar extract --layers --destination extracted \
    && mv extracted/application/*.jar extracted/application/service.jar

FROM eclipse-temurin:25-jre
WORKDIR /service
# What changes least comes first, so a change of the code rebuilds one small
# layer and not the libraries.
COPY --from=build /build/extracted/dependencies/ ./
COPY --from=build /build/extracted/spring-boot-loader/ ./
COPY --from=build /build/extracted/snapshot-dependencies/ ./
COPY --from=build /build/extracted/application/ ./
# An account of no one, which cannot change the files of the service.
USER 10001:10001
ENTRYPOINT ["java", "-jar", "service.jar"]
