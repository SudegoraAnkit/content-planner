# Multi-stage build for CreatorDesk (Spring Boot 4.2 + Java 21)
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
ENV SERVER_ADDRESS=0.0.0.0
ENV SERVER_PORT=8080
ENV APP_DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8080
CMD ["sh", "-c", "java -jar /app/app.jar --server.address=${SERVER_ADDRESS} --server.port=${PORT:-${SERVER_PORT}} --app.data-dir=${APP_DATA_DIR}"]
