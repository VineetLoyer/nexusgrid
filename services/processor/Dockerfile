FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src src
RUN mvn -B package -DskipTests
FROM eclipse-temurin:21-jre-alpine
RUN adduser -D -u 10001 nexusgrid
COPY --from=build /src/target/processor-1.0.0.jar /app.jar
USER nexusgrid
ENTRYPOINT ["java","-XX:MaxRAMPercentage=70","-jar","/app.jar"]
