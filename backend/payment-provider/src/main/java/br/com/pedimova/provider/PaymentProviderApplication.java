package br.com.pedimova.provider;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Stands for the payment provider, a company outside Pedimova (ADR 0025). It answers as
 * one would, over HTTP, and charges nobody.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class PaymentProviderApplication {

	public static void main(String[] args) {
		SpringApplication.run(PaymentProviderApplication.class, args);
	}

}
