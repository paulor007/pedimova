package br.com.pedimova.provider;

import io.micrometer.core.instrument.config.MeterFilter;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Where the faults of the lab are, and where they are not.
 */
@Configuration(proxyBeanMethods = false)
class LabConfiguration {

	@Bean
	WebMvcConfigurer faultsOfTheCharges(LabFaultInterceptor interceptor) {
		return new WebMvcConfigurer() {
			@Override
			public void addInterceptors(InterceptorRegistry registry) {
				registry.addInterceptor(interceptor).addPathPatterns("/charges/**");
			}
		};
	}

	// The monitoring shows how the provider is for everybody (RF29): a call that failed
	// because a visitor asked it to says nothing of that. It is still in its trace.
	@Bean
	MeterFilter noNumbersOfTheSimulatedFaults() {
		return MeterFilter.deny((id) -> id.getTag(LabFaultInterceptor.TAG) != null);
	}

}
